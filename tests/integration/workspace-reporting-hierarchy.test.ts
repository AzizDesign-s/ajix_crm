import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_reporting_hierarchy_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace reporting hierarchy", () => {
  it("shows actual links only when both member records are visible and refuses foreign, ordinary, and low-AAL requests", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const employeeUser = await userId("sara@falcon.dev");
    const sameTeamActor = await userId("manager@falcon.dev");
    const outOfTeamUser = await userId("rahul@falcon.dev");
    const query = "select workspace_reporting_hierarchy($1) as graph";

    await asUser({ email: "owner@falcon.dev", aal: "aal1" }, async (db) => {
      await expectDbError(db, query, [org], /permission/i);
    });
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, query, [other], /permission/i);
    });
    await asUser({ email: "sara@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, query, [org], /permission/i);
    });

    let employee = "",
      outOfTeam = "",
      actor = "";
    await withSetup(
      async (db) => {
        const inScopeTeam = (
          await db.query("insert into teams(organization_id,name) values($1,'Synthetic Hierarchy Team') returning id", [
            org,
          ])
        ).rows[0].id;
        const rows = (await db.query("select id,user_id from organization_memberships where organization_id=$1", [org]))
          .rows;
        employee = rows.find((m) => m.user_id === employeeUser).id;
        outOfTeam = rows.find((m) => m.user_id === outOfTeamUser).id;
        actor = rows.find((m) => m.user_id === sameTeamActor).id;
        await db.query("update organization_memberships set team_id=$1 where id in ($2,$3)", [
          inScopeTeam,
          employee,
          actor,
        ]);
        await db.query("update organization_memberships set team_id=null where id=$1", [outOfTeam]);
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.read','all' from organization_memberships where id=$1 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [actor],
        );
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.manage','team' from organization_memberships where id=$1 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [actor],
        );
        await db.query(
          "insert into private.workspace_reporting_managers(organization_id,employee_id,manager_id) values($1,$2,$3)",
          [org, employee, outOfTeam],
        );
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        const graph = (await db.query(query, [org])).rows[0].graph;
        expect(graph).toMatchObject({ limited: false });
        expect(graph.nodes.map((x: { id: string }) => x.id).sort()).toEqual([employee, actor].sort());
        const node = graph.nodes.find((x: { id: string }) => x.id === employee);
        expect(Object.keys(node).sort()).toEqual(["id", "manager_id", "name"]);
        expect(node.manager_id).toBeNull();

        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: await userId("owner@falcon.dev"), role: "authenticated", aal: "aal2" }),
        ]);
        await db.query("set local role authenticated");
        const full = (await db.query(query, [org])).rows[0].graph;
        expect(full.nodes.find((x: { id: string }) => x.id === employee).manager_id).toBe(outOfTeam);
        expect(full.nodes.some((x: { id: string }) => x.id === outOfTeam)).toBe(true);
      },
    );
  });
});
