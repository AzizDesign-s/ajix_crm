import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_TEAM_TARGET === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_team_target_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace team sales targets", () => {
  it("enforces AAL2 and team boundaries and excludes different currencies", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev"),
      sara = await userId("sara@falcon.dev");
    let team: string, another: string;
    await withSetup(
      async (db) => {
        const teams = (
          await db.query(
            "select team_id,role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0];
        team = teams.team_id;
        another = (
          await db.query("select id from public.teams where organization_id=$1 and id<>$2 limit 1", [org, team])
        ).rows[0].id;
        await db.query(
          `insert into public.role_permissions(organization_id,role_id,permission_key,scope)
    select $1,$2,p.key,'team'::public.record_scope from unnest(array['reports.read','deals.read']) p(key)
    on conflict(role_id,permission_key) do update set scope='team'`,
          [org, teams.role_id],
        );
        const stage = (
          await db.query(
            "select id,pipeline_id from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
            [org],
          )
        ).rows[0];
        // Won entry sets won_at=now(); statement timestamp for the later read is beyond it.
        for (const [currency, value] of [["AED", "17.25"]]) {
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) values($1,$2,$3,'QA team wins',$4,$5,$6)",
            [org, stage.pipeline_id, stage.id, currency, value, sara],
          );
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = "select public.workspace_team_sales_targets($1) data";
        const write = "select public.set_workspace_team_sales_target($1,$2,$3,$4,$5) result";
        const ownerRead = (await db.query(read, [org])).rows[0].data;
        await db.query(
          "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) select $1, pipeline_id,id,'Separate USD result','USD',100,$2 from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
          [org, sara],
        );
        expect((await db.query(read, [org])).rows[0].data.rows).toEqual(ownerRead.rows);
        const args = [org, team, ownerRead.month, ownerRead.currency, "100.25"];
        expect((await db.query(write, args)).rows[0].result).toBe("saved");
        expect((await db.query(write, args)).rows[0].result).toBe("unchanged");
        await expectDbError(db, write, [org, team, ownerRead.month, ownerRead.currency, "100.251"], /invalid/i);
        await expectDbError(db, read, [foreign], /permission/i);
        await expectDbError(db, "select target from private.workspace_team_sales_targets", [], /permission/i);
        const claims = async (sub: string, aal: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        await claims(owner, "aal1");
        await expectDbError(db, write, args, /permission/i);
        await claims(manager, "aal2");
        const data = (await db.query(read, [org])).rows[0].data;
        expect(data.rows.map((r: { id: string }) => r.id)).toEqual([team]);
        expect(data.can_set).toBe(false);
        const before = ownerRead.rows.find((r: { id: string }) => r.id === team);
        expect(data.rows[0]).toMatchObject({ id: team, target: "100.25", won: before.won });
        expect(Number(before.won)).toBeGreaterThanOrEqual(17.25);
        // Other-team targets are not writable, including via supplied team ID.
        await expectDbError(db, write, [org, another, ownerRead.month, ownerRead.currency, "500"], /permission/i);
      },
    );
  });
});
