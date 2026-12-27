import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_EFFECTIVE_FULL_POOL !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_license_qa", "/ajix_full_pool_qa", "/ajix_org_foundation_qa"].includes(url.pathname) &&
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

suite("disposable effective full capacity", () => {
  it("enforces explicit Full capacity while preserving legacy pricing and existing members", async () => {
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

      const configure = "select public.set_subscription_full_capacity($1,$2,$3,$4) as result";
      const summary = "select public.platform_workspace_seat_summary($1) as result";
      const preview = "select public.preview_subscription_full_capacity($1,$2) as result";
      const sub = provision.subscription_id;
      const orgId = provision.organization_id;
      expect((await db.query(preview, [sub, 1])).rows[0]?.result).toMatchObject({
        legacy_limit: 2,
        current_pool: null,
        current_limit: 2,
        projected_limit: 1,
        current_active: 0,
        current_reserved: 1,
      });
      expect((await db.query(configure, [sub, version, null, 1])).rows[0]?.result).toBe("configured");
      expect((await db.query(configure, [sub, version, null, 4])).rows[0]?.result).toBe("conflict");
      expect((await db.query(summary, [orgId])).rows[0]?.result).toMatchObject({
        active: 0,
        reserved: 1,
        limit: 1,
        available: 0,
      });
      await actor(db, owner, "aal1");
      await expectDbError(db, configure, [sub, version, 1, 2], /permission/i);
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      await db.query("reset role");
      const reserve =
        "select private.create_invitation_row('organization',$1,$2,'Synthetic reservation',(select id from public.organization_roles where organization_id=$1 and key='org_admin'),null,null)";
      await expectDbError(db, reserve, [orgId, randomUUID() + "@example.test"], /seat limit reached/i);
      await actor(db, staff, "aal2");
      expect((await db.query(configure, [sub, version, 1, 0])).rows[0]?.result).toBe("configured");
      expect((await db.query(summary, [orgId])).rows[0]?.result).toMatchObject({
        active: 1,
        reserved: 0,
        limit: 0,
        available: 0,
        over_limit: 1,
      });
      expect((await db.query(configure, [sub, version, 0, 10])).rows[0]?.result).toBe("configured");
      expect((await db.query(summary, [orgId])).rows[0]?.result).toMatchObject({ active: 1, limit: 2, available: 1 });
      await db.query("reset role");
      expect(
        (await db.query("select user_limit,price::text from public.subscriptions where id=$1", [sub])).rows,
      ).toEqual([{ user_limit: 2, price: "125.00" }]);
      expect(
        (
          await db.query(
            "select count(*)::int n from public.audit_logs where entity_id=$1 and action='subscription.full_capacity_configured'",
            [sub],
          )
        ).rows[0]?.n,
      ).toBe(3);

      const nextVersion = (
        await db.query(
          "insert into public.package_versions(package_id,version,monthly_price,user_limit) values($1,2,125,2) returning id",
          [pkg],
        )
      ).rows[0]?.id;
      await db.query("update public.package_versions set is_published=true,published_at=now() where id=$1", [
        nextVersion,
      ]);
      await db.query("update public.subscriptions set package_version_id=$1 where id=$2", [nextVersion, sub]);
      await db.query("update public.subscriptions set package_version_id=$1 where id=$2", [version, sub]);
      await actor(db, staff, "aal2");
      expect((await db.query(preview, [sub, 1])).rows[0]?.result).toMatchObject({
        current_pool: null,
        current_limit: 2,
      });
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
