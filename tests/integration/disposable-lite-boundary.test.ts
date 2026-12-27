import { assignDisposableRestrictedLicense, clearDisposableRestrictedLicense } from "./restricted-license-fixture";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_LITE_BOUNDARY !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    !["/ajix_lite_boundary_qa", "/ajix_lite_boundary_lifecycle_qa"].includes(url.pathname)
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

suite("disposable Lite task boundary", () => {
  it("permits only explicitly granted Lite task reads and forward status updates", async () => {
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
      const read = "select public.workspace_lite_assigned_tasks($1) as result";
      const write = "select public.set_workspace_lite_task_status($1,$2,$3,$4) as result";
      const call = async (query: string, values: unknown[]) => (await db.query(query, values)).rows[0]?.result;
      await actor(db, owner, "aal1");
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      await db.query("reset role");
      await db.query("select set_config('request.jwt.claims','{}',true)");
      const liteUser = randomUUID(),
        membership = randomUUID(),
        role = randomUUID();
      await db.query("insert into auth.users(id,email) values($1,$2)", [liteUser, liteUser + "@example.test"]);
      await db.query(
        "insert into public.organization_roles(id,organization_id,key,name) values($1,$2,'qa_lite','Synthetic Lite role')",
        [role, org],
      );
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'activities.read','all'),($1,$2,'activities.update','all')",
        [org, role],
      );
      const member =
        "insert into public.organization_memberships(id,organization_id,user_id,role_id,status,license_key) values($1,$2,$3,$4,'active','lite')";
      await expectDbError(db, member, [membership, org, liteUser, role], /supported_license/i);
      await db.query(member.replace("'active','lite'", "'active','full'"), [membership, org, liteUser, role]);
      const mine = randomUUID(),
        other = randomUUID(),
        callId = randomUUID(),
        deleted = randomUUID();
      const create =
        "insert into public.activities(id,organization_id,type,subject,description,owner_id,due_at,deleted_at) values($1,$2,$3,'unshared case name','unshared customer note',$4,now()+interval '1 day',$5)";
      await actor(db, liteUser, "aal2");
      await expectDbError(db, read, [org], /permission/i);
      await db.query("reset role");
      await assignDisposableRestrictedLicense(db, staff, org, sub, membership, "lite");
      await actor(db, liteUser, "aal1");
      await expectDbError(db, read, [org], /permission/i);
      await actor(db, liteUser, "aal2");
      expect(await call(read, [org])).toEqual([]);
      await expectDbError(db, read, [randomUUID()], /permission/i);
      await expectDbError(db, write, [org, mine, "open", "completed"], /permission/i);
      expect((await db.query("select public.my_access_summary() as result")).rows[0]?.result.organizations).toEqual([]);
      await db.query("reset role");
      await clearDisposableRestrictedLicense(db, staff, org, sub, membership, "lite", "full");
      await assignDisposableRestrictedLicense(db, staff, org, sub, membership, "lite", true);
      await db.query(create, [mine, org, "task", liteUser, null]);
      await db.query(create, [other, org, "task", owner, null]);
      await db.query(create, [callId, org, "call", owner, null]);
      await db.query(create, [deleted, org, "task", liteUser, new Date()]);
      await actor(db, liteUser, "aal2");
      expect(await call(read, [org])).toEqual([
        { id: mine, status: "open", priority: "medium", due_at: expect.any(String), completed_at: null },
      ]);
      expect(await call(write, [org, other, "open", "completed"])).toBe("conflict");
      expect(await call(write, [org, callId, "open", "completed"])).toBe("conflict");
      await expectDbError(db, write, [org, mine, "open", "cancelled"], /unsupported task status/i);
      expect(await call(write, [org, mine, "open", "in_progress"])).toBe("updated");
      expect(await call(write, [org, mine, "open", "completed"])).toBe("conflict");
      expect(await call(write, [org, mine, "in_progress", "completed"])).toBe("updated");
      await expectDbError(db, write, [org, mine, "completed", "in_progress"], /unsupported task status/i);
      await db.query("reset role");
      expect(
        (
          await db.query("select status,subject,description,owner_id,completed_by from public.activities where id=$1", [
            mine,
          ])
        ).rows[0],
      ).toMatchObject({
        status: "completed",
        subject: "unshared case name",
        description: "unshared customer note",
        owner_id: liteUser,
        completed_by: liteUser,
      });
      expect(
        (
          await db.query(
            "select count(*)::int n from public.audit_logs where entity_id=$1 and action='lite_task.status_changed'",
            [mine],
          )
        ).rows[0]?.n,
      ).toBe(2);
      await db.query(
        "update public.subscriptions set status='grace',grace_ends_at=now()-interval '1 day' where id=$1",
        [sub],
      );
      await actor(db, liteUser, "aal2");
      expect((await call(read, [org])).length).toBe(1);
      await expectDbError(db, write, [org, mine, "open", "completed"], /permission/i);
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
