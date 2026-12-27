import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_LICENSE_REQUESTS !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_license_qa", "/ajix_license_requests_qa", "/ajix_org_foundation_qa"].includes(url.pathname) &&
      !/^\/(?:test|qa|disposable)[_a-z0-9-]*$/i.test(url.pathname))
  )
    throw new Error("Commercial acceptance requires a numeric loopback test/qa/disposable database and no URL options");
  return true;
}

const suite = isolatedTarget() ? describe : describe.skip;
afterAll(closePool);

async function actor(db: PoolClient, sub: string, aal: "aal1" | "aal2") {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal }),
  ]);
}

suite("disposable license requests", () => {
  it("records and closes manual license requests without a contract mutation", async () => {
    const db = await getPool().connect();
    const staff = randomUUID(),
      owner = randomUUID(),
      name = "qa-commercial-" + owner;
    const ownerEmail = owner + "@example.test";
    try {
      await db.query("begin");
      await db.query("insert into auth.users(id,email) values($1,$2),($3,$4)", [
        staff,
        staff + "@example.test",
        owner,
        ownerEmail,
      ]);
      const staffRow = await db.query(
        "insert into public.platform_users(user_id,role_id,status,mfa_required) select $1,id,'active',true from public.platform_roles where key='super_admin'",
        [staff],
      );
      expect(staffRow.rowCount).toBe(1);

      await actor(db, staff, "aal2");
      const pkg = (
        await db.query<{ id: string }>(
          "insert into public.packages(key,name,tier,created_by) values($1,$1,'custom',$2) returning id",
          [name, staff],
        )
      ).rows[0]!.id;
      const version = (
        await db.query<{ id: string }>(
          "insert into public.package_versions(package_id,version,monthly_price,user_limit,storage_limit_mb,created_by) values($1,1,125,2,500,$2) returning id",
          [pkg, staff],
        )
      ).rows[0]!.id;
      await db.query(
        "insert into public.package_version_modules(package_version_id,module_key,inclusion) values($1,'leads','included'),($1,'marketing','optional')",
        [version],
      );
      const input = {
        name,
        slug: name,
        package_version_id: version,
        subscription: { mode: "trial", billing_cycle: "monthly" },
        owner: { email: ownerEmail, full_name: "Fictional QA Owner" },
      };
      await expectDbError(db, "select public.provision_organization($1)", [input], /current published version/i);
      await db.query("update public.package_versions set is_published=true,published_at=now() where id=$1", [version]);
      await db.query("update public.packages set current_version_id=$1 where id=$2", [version, pkg]);

      const provision = (
        await db.query<{ result: { organization_id: string; subscription_id: string; invitation_token: string } }>(
          "select public.provision_organization($1) as result",
          [input],
        )
      ).rows[0]!.result;
      expect(provision.organization_id).toBeTruthy();

      const org = provision.organization_id,
        sub = provision.subscription_id;
      const request = "select public.request_organization_license_change($1,$2,$3) as result";
      const list = "select public.organization_license_change_requests($1) as result";
      const platformList = "select public.platform_subscription_license_change_requests($1) as result";
      const cancel = "select public.cancel_organization_license_change($1,$2) as result";
      const review = "select public.review_platform_license_change($1,$2,$3) as result";
      const call = async (query: string, values: unknown[]) => (await db.query(query, values)).rows[0]?.result;
      await actor(db, owner, "aal1");
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      expect(await call(request, [org, "increase", 2])).toBe("requested");
      expect(await call(request, [org, "increase", 4])).toBe("duplicate");
      const queued = (await call(list, [org]))[0];
      expect(queued).toMatchObject({ status: "pending", quantity: 2, request_kind: "increase", renewal_at: null });
      expect(queued).not.toHaveProperty("requested_by");
      await expectDbError(db, request, [randomUUID(), "increase", 1], /permission/i);
      await expectDbError(db, platformList, [sub], /permission/i);
      await expectDbError(db, review, [sub, queued.id, "reviewed"], /permission/i);
      expect(await call(cancel, [org, queued.id])).toBe("cancelled");
      expect(await call(cancel, [org, queued.id])).toBe("not_pending");
      await db.query("reset role");
      await db.query("update public.subscriptions set current_period_end=now()+interval '30 days' where id=$1", [sub]);
      await actor(db, owner, "aal1");
      expect(await call(request, [org, "reduce_at_renewal", 1])).toBe("requested");
      const reduction = (await call(list, [org]))[0];
      expect(reduction).toMatchObject({ status: "pending", quantity: 1, request_kind: "reduce_at_renewal" });
      expect(reduction.renewal_at).toBeTruthy();
      await actor(db, staff, "aal1");
      await expectDbError(db, review, [sub, reduction.id, "reviewed"], /permission/i);
      await actor(db, staff, "aal2");
      expect((await call(platformList, [sub])).length).toBe(2);
      expect(await call(review, [randomUUID(), reduction.id, "reviewed"])).toBe("not_pending");
      expect(await call(review, [sub, reduction.id, "reviewed"])).toBe("reviewed");
      expect(await call(review, [sub, reduction.id, "declined"])).toBe("not_pending");
      await db.query("reset role");
      expect(
        (await db.query("select user_limit,price::text from public.subscriptions where id=$1", [sub])).rows,
      ).toEqual([{ user_limit: 2, price: "125.00" }]);
      expect(
        (
          await db.query(
            "select count(*)::int n from public.audit_logs where organization_id=$1 and entity_type='workspace_license_change_requests'",
            [org],
          )
        ).rows[0]?.n,
      ).toBe(4);
    } finally {
      try {
        await db.query("rollback");
      } finally {
        db.release();
      }
    }
    expect((await getPool().query("select id from public.organizations where slug=$1", [name])).rowCount).toBe(0);
  });
});
