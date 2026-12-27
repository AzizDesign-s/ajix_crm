import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_LICENSE_POOLS !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_license_qa", "/ajix_license_version_qa", "/ajix_org_foundation_qa"].includes(url.pathname) &&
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

suite("disposable versioned license pools", () => {
  it("keeps published license terms immutable and captures optional reference terms without repricing", async () => {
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

      const configure = "select public.set_package_version_license_term($1,$2,$3,$4,$5)";
      await expectDbError(db, configure, [version, "invalid", 1, 10, null], /invalid license term/i);
      await expectDbError(db, configure, [version, "billing", -1, null, null], /invalid license term/i);
      await db.query(configure, [version, "full", 2, 175, null]);
      await db.query(configure, [version, "lite", 4, null, 800]);
      await db.query(configure, [version, "billing", 0, null, null]);
      await db.query(configure, [version, "billing", null, null, null]);
      await db.query("update public.package_versions set is_published=true,published_at=now() where id=$1", [version]);
      await db.query("update public.packages set current_version_id=$1 where id=$2", [version, pkg]);

      const provision = (
        await db.query<{ result: { organization_id: string; subscription_id: string; invitation_token: string } }>(
          "select public.provision_organization($1) as result",
          [input],
        )
      ).rows[0]!.result;
      expect(provision.organization_id).toBeTruthy();

      const capture = "select public.capture_subscription_license_terms($1) as result";
      expect((await db.query(capture, [provision.subscription_id])).rows[0]?.result).toBe("captured");
      expect((await db.query(capture, [provision.subscription_id])).rows[0]?.result).toBe("already_captured");
      await expectDbError(db, configure, [version, "full", 2, 300, 400], /draft package version/i);
      await actor(db, owner, "aal1");
      await expectDbError(db, configure, [version, "full", 2, 300, 400], /permission/i);
      await expectDbError(db, capture, [provision.subscription_id], /permission/i);
      await db.query("reset role");
      const snapshot = (
        await db.query(
          "select currency, terms from private.subscription_license_term_snapshots where subscription_id=$1",
          [provision.subscription_id],
        )
      ).rows;
      expect(snapshot).toEqual([
        {
          currency: "AED",
          terms: [
            { license_key: "full", seat_capacity: 2, monthly_price_minor: 175, annual_price_minor: null },
            { license_key: "lite", seat_capacity: 4, monthly_price_minor: null, annual_price_minor: 800 },
          ],
        },
      ]);
      expect(
        (
          await db.query("select user_limit,price::text from public.subscriptions where id=$1", [
            provision.subscription_id,
          ])
        ).rows,
      ).toEqual([{ user_limit: 2, price: "125.00" }]);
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
