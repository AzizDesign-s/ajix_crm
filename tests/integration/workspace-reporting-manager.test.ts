import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_reporting_manager_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace reporting managers", () => {
  it("gates assignments, rejects invalid hierarchy edges, and does not broaden membership permissions", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const membership = async (tenant: string, email: string) =>
      (
        await getPool().query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
          tenant,
          await userId(email),
        ])
      ).rows[0].id;
    const employee = await membership(org, "sara@falcon.dev");
    const peer = await membership(org, "rahul@falcon.dev");
    const manager = await membership(org, "manager@falcon.dev");
    const owner = await membership(org, "owner@falcon.dev");
    const foreign = await membership(other, "omar@oasis.dev");
    const save = "select workspace_set_reporting_manager($1,$2,$3,$4)";
    const read = "select workspace_reporting_manager($1,$2) as report";

    await asUser({ email: "owner@falcon.dev", aal: "aal1" }, async (db) => {
      await expectDbError(db, save, [org, employee, manager, true], /permission/i);
    });
    await asUser({ email: "sara@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, save, [org, employee, manager, true], /permission/i);
      await expectDbError(db, read, [org, peer], /permission/i);
    });
    await withSetup(
      async (db) => {
        await db.query("update organization_memberships set status='deactivated' where id=$1", [manager]);
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        await expectDbError(db, save, [org, employee, manager, true], /permission/i);
        expect((await db.query(read, [org, employee])).rows[0].report.candidates).not.toContainEqual(
          expect.objectContaining({ id: manager }),
        );
      },
    );
    await withSetup(
      async (db) => {
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.read','all' from organization_memberships where id=$1 on conflict (role_id,permission_key) do update set scope=excluded.scope",
          [manager],
        );
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.manage','team' from organization_memberships where id=$1 on conflict (role_id,permission_key) do update set scope=excluded.scope",
          [manager],
        );
        const group = (
          await db.query("insert into teams(organization_id,name) values($1,'Synthetic Reporting Team') returning id", [
            org,
          ])
        ).rows[0].id;
        await db.query("update organization_memberships set team_id=$1 where id in ($2,$3)", [
          group,
          employee,
          manager,
        ]);
        await db.query("update organization_memberships set team_id=null where id=$1", [peer]);
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        await expectDbError(db, save, [org, employee, peer, true], /permission/i);
        await expectDbError(db, save, [org, peer, manager, true], /permission/i);
        await db.query(save, [org, employee, manager, true]);
        expect((await db.query(read, [org, employee])).rows[0].report.manager.id).toBe(manager);
        await db.query(save, [org, employee, null, true]);
        expect((await db.query(read, [org, employee])).rows[0].report.manager).toBeNull();
      },
    );
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, save, [org, employee, manager, false], /confirm/i);
      await expectDbError(db, save, [org, employee, employee, true], /permission/i);
      await expectDbError(db, save, [org, employee, foreign, true], /permission/i);
      await expectDbError(db, save, [org, owner, manager, true], /permission/i);
      await expectDbError(db, "select * from private.workspace_reporting_managers", [], /permission/i);
      const access = async () =>
        (await db.query("select role_id, status, license_key from organization_memberships where id=$1", [employee]))
          .rows[0];
      const before = await access();
      await db.query(save, [org, employee, peer, true]);
      expect((await db.query(read, [org, employee])).rows[0].report.manager.id).toBe(peer);
      await expectDbError(db, save, [org, peer, employee, true], /cycle/i);
      expect(await access()).toEqual(before);

      await db.query("reset role");
      expect(
        (
          await db.query(
            "select count(*)::int as n from audit_logs where organization_id=$1 and action='workspace.employee.reporting_manager_updated' and entity_id=$2",
            [org, employee],
          )
        ).rows[0].n,
      ).toBe(1);
      await db.query("update organization_memberships set status='deactivated' where id=$1", [peer]);
      expect(
        (await db.query("select * from private.workspace_reporting_managers where employee_id=$1", [employee])).rows,
      ).toEqual([]);
    });
  });
});
