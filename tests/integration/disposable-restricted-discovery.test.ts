import { assignDisposableRestrictedLicense, clearDisposableRestrictedLicense } from "./restricted-license-fixture";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_RESTRICTED_DISCOVERY !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    !["/ajix_restricted_discovery_qa", "/ajix_restricted_discovery_lifecycle_qa"].includes(url.pathname)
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

suite("disposable restricted workspace discovery", () => {
  it("isolates explicit restricted grants from the ordinary portal and other workspaces", async () => {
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
          "insert into public.package_versions(package_id,version,monthly_price,user_limit,storage_limit_mb,created_by) values($1,1,125,3,500,$2) returning id",
          [pkg, staff],
        )
      ).rows[0]!.id;
      await db.query(
        "insert into public.package_version_modules(package_version_id,module_key,inclusion) values($1,'leads','included'),($1,'marketing','optional'),($1,'activities','included')",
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
      const discovery = "select public.discover_restricted_workspaces() as result";
      const read = async () => (await db.query(discovery)).rows[0]?.result;
      await actor(db, owner, "aal1");
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      await db.query("reset role");
      await db.query("select set_config('request.jwt.claims','{}',true)");
      const lite = randomUUID(),
        bill = randomUUID(),
        liteMem = randomUUID(),
        billMem = randomUUID(),
        role = randomUUID();
      await db.query("insert into auth.users(id,email) values($1,$2),($3,$4)", [
        lite,
        lite + "@example.test",
        bill,
        bill + "@example.test",
      ]);
      await db.query(
        "insert into public.organization_roles(id,organization_id,key,name) values($1,$2,'qa_restricted','Synthetic restricted role')",
        [role, org],
      );
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'activities.read','all'),($1,$2,'activities.update','all')",
        [org, role],
      );
      const add =
        "insert into public.organization_memberships(id,organization_id,user_id,role_id,status) values($1,$2,$3,$4,'active')";
      await db.query(add, [liteMem, org, lite, role]);
      await assignDisposableRestrictedLicense(db, staff, org, sub, liteMem, "lite", true);
      await db.query(add, [billMem, org, bill, role]);
      await assignDisposableRestrictedLicense(db, staff, org, sub, billMem, "billing");
      await actor(db, lite, "aal1");
      await expectDbError(db, discovery, [], /permission/i);
      await actor(db, lite, "aal2");
      expect(await read()).toEqual([
        { organization_id: org, name, license_key: "lite", subscription_id: sub, can_update_tasks: true },
      ]);
      await expectDbError(db, "select public.workspace_lite_assigned_tasks($1)", [randomUUID()], /permission/i);
      expect((await db.query("select public.my_access_summary() as result")).rows[0]?.result.organizations).toEqual([]);
      await actor(db, bill, "aal2");
      expect(await read()).toEqual([
        { organization_id: org, name, license_key: "billing", subscription_id: sub, can_update_tasks: false },
      ]);
      await expectDbError(db, "select public.workspace_lite_assigned_tasks($1)", [org], /permission/i);
      expect((await db.query("select public.my_access_summary() as result")).rows[0]?.result.organizations).toEqual([]);
      await actor(db, owner, "aal2");
      expect(await read()).toEqual([]);
      await db.query("reset role");
      await clearDisposableRestrictedLicense(db, staff, org, sub, billMem, "billing", "revoke");
      await actor(db, bill, "aal2");
      expect(await read()).toEqual([]);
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
