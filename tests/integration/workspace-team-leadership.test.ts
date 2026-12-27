import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_team_leadership_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace team leadership", () => {
  it("honors same-team permission and audit while refusing direct, unverified, cross-tenant and inactive changes", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const manager = await userId("manager@falcon.dev"),
      employee = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    const outsider = await userId("omar@oasis.dev"),
      owner = await userId("owner@falcon.dev");
    let team = "",
      separate = "",
      foreign = "";
    const list = "select workspace_leader_manageable_teams($1) as ids";
    const save = "select workspace_set_team_leader($1,$2,$3,$4)";
    const read = "select workspace_team_leadership($1,$2) as info";
    await asUser({ email: "owner@falcon.dev", aal: "aal1" }, async (db) => {
      expect((await db.query(list, [org])).rows[0].ids).toEqual([]);
    });
    await withSetup(
      async (db) => {
        const create = async (workspace: string, name: string) =>
          (await db.query("insert into teams(organization_id,name) values($1,$2) returning id", [workspace, name]))
            .rows[0].id;
        team = await create(org, "Synthetic Lead QA");
        separate = await create(org, "Synthetic Outside Team");
        foreign = await create(other, "Synthetic Foreign Team");
        await db.query(
          "update organization_memberships set team_id=$1 where organization_id=$2 and user_id in ($3,$4,$5)",
          [team, org, manager, employee, owner],
        );
        await db.query(
          "update organization_memberships set team_id=$1,status='deactivated' where organization_id=$2 and user_id=$3",
          [team, org, peer],
        );
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.read','all' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, manager],
        );
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'team.manage','team' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, manager],
        );
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        expect((await db.query(list, [org])).rows[0].ids).toEqual([team]);
        expect((await db.query(list, [other])).rows[0].ids).toEqual([]);
        await expectDbError(db, read, [other, foreign], /permission/i);
        await expectDbError(db, save, [org, separate, employee, true], /permission/i);
        for (const target of [owner, outsider, peer])
          await expectDbError(db, save, [org, team, target, true], /permission/i);
        await expectDbError(db, save, [org, team, employee, false], /confirm/i);
        await expectDbError(
          db,
          "update teams set leader_id=$1 where id=$2",
          [employee, team],
          /permission|workspace settings action/i,
        );
        await expectDbError(
          db,
          "insert into teams(organization_id,name,leader_id) values($1,'Direct Attempt',$2)",
          [org, employee],
          /permission|workspace settings action/i,
        );
        const membership = async () =>
          (
            await db.query(
              "select role_id,status,license_key,team_id from organization_memberships where organization_id=$1 and user_id=$2",
              [org, employee],
            )
          ).rows[0];
        const prior = await membership();
        await db.query(save, [org, team, employee, true]);
        expect((await db.query(read, [org, team])).rows[0].info.leader_id).toBe(employee);
        expect(await membership()).toEqual(prior);
        await db.query(save, [org, team, null, true]);
        expect((await db.query(read, [org, team])).rows[0].info.current).toBe(false);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int as n from audit_logs where organization_id=$1 and entity_id=$2 and action='workspace.team.leader_updated'",
              [org, team],
            )
          ).rows[0].n,
        ).toBe(2);
      },
    );
  });
});
