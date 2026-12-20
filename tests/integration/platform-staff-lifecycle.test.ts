import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const suite = TEST_DATABASE_URL ? describe : describe.skip;
afterAll(closePool);

suite("platform staff lifecycle RPC", () => {
  const normal = "sara@falcon.dev";
  const admin = "admin@ajix.dev";
  const setup = async (db: Parameters<Parameters<typeof withSetup>[0]>[0]) => {
    await db.query("update platform_users set mfa_required = false where user_id = $1", [await userId(admin)]);
    await db.query(`insert into platform_roles (key, name) values ('qa_lifecycle_empty', 'QA no permissions');
      insert into platform_users (user_id, role_id)
      select u.id, r.id from auth.users u cross join platform_roles r
       where u.email = 'sara@falcon.dev' and r.key = 'qa_lifecycle_empty';`);
  };

  it("requires AAL2 even for an actor with no MFA requirement", async () => {
    await withSetup(setup, { email: admin, aal: "aal1" }, async (db) => {
      await expectDbError(
        db,
        "select update_platform_staff_access($1, p_status => 'deactivated')",
        [await userId(normal)],
        /permission/i,
      );
    });
  });

  it("blocks direct updates and self changes, but allows audited deactivation and reactivation", async () => {
    await withSetup(setup, { email: admin, aal: "aal2" }, async (db) => {
      const target = await userId(normal);
      await expectDbError(
        db,
        "update platform_users set status = 'deactivated' where user_id = $1",
        [target],
        /permission/i,
      );
      await expectDbError(
        db,
        "select update_platform_staff_access($1, p_status => 'deactivated')",
        [await userId(admin)],
        /permission/i,
      );
      await db.query("select update_platform_staff_access($1, p_status => 'deactivated')", [target]);
      await actAsTarget();
      expect((await db.query("select private.is_platform_user() as ok")).rows[0].ok).toBe(false);
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: await userId(admin), aal: "aal2", role: "authenticated" }),
      ]);
      await db.query("select update_platform_staff_access($1, p_status => 'active')", [target]);
      await db.query("reset role");
      const row = (await db.query("select status, deactivated_at from platform_users where user_id = $1", [target]))
        .rows[0];
      expect(row).toEqual({ status: "active", deactivated_at: null });
      const audit = await db.query(
        "select action from audit_logs where entity_type = 'platform_users' and entity_id = $1 and actor_id = $2",
        [target, await userId(admin)],
      );
      expect(audit.rowCount).toBe(2);

      async function actAsTarget() {
        await db.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: target, aal: "aal2", role: "authenticated" }),
        ]);
      }
    });
  });

  it("does not let delegated management modify a Super Admin or assign permissions it does not hold", async () => {
    await withSetup(
      async (db) => {
        await setup(db);
        await db.query(`insert into platform_role_permissions (role_id, permission_key)
        select id, 'platform_users.manage' from platform_roles where key = 'qa_lifecycle_empty';`);
        await db.query(`insert into platform_users (user_id, role_id)
        select u.id, r.id from auth.users u cross join platform_roles r
        where u.email = 'rahul@falcon.dev' and r.key = 'qa_lifecycle_empty';`);
      },
      { email: normal, aal: "aal2" },
      async (db) => {
        const other = await userId("rahul@falcon.dev");
        const high = (await db.query("select id from platform_roles where key = 'super_admin'")).rows[0].id;
        await expectDbError(
          db,
          "select update_platform_staff_access($1, p_status => 'deactivated')",
          [await userId(admin)],
          /permission/i,
        );
        await expectDbError(db, "select update_platform_staff_access($1, p_role => $2)", [other, high], /permission/i);
        await expectDbError(db, "select update_platform_staff_access($1, p_mfa => false)", [other], /permission/i);
      },
    );
  });
});
