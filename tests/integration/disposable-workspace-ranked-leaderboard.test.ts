import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_ranked_leaderboard_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("dashboard authorized ranked leaderboard", () => {
  it("ranks the complete qualified cohort before limiting, shares ties, and excludes other currencies and inactive owners", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev");
    let team: string, otherTeam: string, role: string;
    const cohort: Array<{ id: string; name: string; value: number; team: string }> = [];
    await withSetup(
      async (db) => {
        const m = (
          await db.query(
            "select team_id,role_id from organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0];
        team = m.team_id;
        role = m.role_id;
        otherTeam = (
          await db.query("select team_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            rahul,
          ])
        ).rows[0].team_id;
        const peerRole = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].role_id;
        await db.query("update subscriptions set user_limit=100 where organization_id=$1 and status='active'", [org]);
        await db.query(
          "update private.subscription_full_capacity c set capacity=100 from subscriptions s where s.id=c.subscription_id and s.organization_id=$1 and c.is_current",
          [org],
        );
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) values ($1,$2,'deals.read','team') on conflict(role_id,permission_key) do update set scope='team'",
          [org, role],
        );
        await db.query("update organizations set currency='KWD' where id=$1", [org]);
        await db.query(
          "update deals set deleted_at=now() where organization_id=$1 and currency='KWD' and deleted_at is null",
          [org],
        );
        const stage = (
          await db.query("select id,pipeline_id from pipeline_stages where organization_id=$1 and kind='won' limit 1", [
            org,
          ])
        ).rows[0];
        const addDeal = async (id: string | null, value: number, currency = "KWD", deleted = false) => {
          return (
            await db.query(
              "insert into deals(organization_id,pipeline_id,stage_id,name,owner_id,currency,value,deleted_at) values($1,$2,$3,$4,$5,$6,$7,case when $8::boolean then now() end) returning id",
              [org, stage.pipeline_id, stage.id, "QA rank " + randomUUID(), id, currency, value, deleted],
            )
          ).rows[0].id;
        };
        const createMember = async (i: number, group: string) => {
          const id = randomUUID(),
            name = "Synthetic Rank " + i;
          await db.query("insert into auth.users(id,email) values($1,$2)", [id, id + "@example.test"]);
          await db.query(
            "insert into profiles(id,full_name,email) values($1,$2,$3) on conflict(id) do update set full_name=excluded.full_name",
            [id, name, id + "@example.test"],
          );
          await db.query(
            "insert into organization_memberships(organization_id,user_id,role_id,team_id,status) values($1,$2,$3,$4,'active')",
            [org, id, peerRole, group],
          );
          return { id, name };
        };
        for (let i = 0; i < 12; i++) {
          const group = i < 6 ? team : otherTeam;
          const u = await createMember(i, group);
          // Later-created high-value rows must not disappear due to unordered pre-limit.
          const value = i < 2 ? 100 : i === 10 || i === 11 ? 1000 : (i + 1) * 50;
          await addDeal(u.id, value);
          cohort.push({ ...u, value, team: group });
        }
        await addDeal(cohort[0]!.id, 999999, "USD");
        await addDeal(cohort[0]!.id, 999999, "KWD", true);
        await addDeal(null, 999999);
        const future = await addDeal(cohort[0]!.id, 999999);
        const outside = await addDeal(cohort[1]!.id, 999999);
        await db.query("select private.allow_workflow('deal_stage')");
        await db.query("update deals set won_at=now()+interval '1 hour' where id=$1", [future]);
        await db.query("update deals set won_at=now()-interval '80 days' where id=$1", [outside]);
        const former = await createMember(13, team);
        await addDeal(former.id, 999999);
        // Historical wins may still reference former users; do not rank them.
        await db.query(
          "update organization_memberships set status='deactivated' where organization_id=$1 and user_id=$2",
          [org, former.id],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const rpc = "select public.crm_dashboard($1,now()-interval '30 days',now()) d";
        const read = async () => (await db.query(rpc, [org])).rows[0].d;
        const expected = (group?: string) => {
          const ranked = cohort
            .filter((r) => !group || r.team === group)
            .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
          let rank = 0,
            last = -1;
          return ranked
            .map((r) => {
              if (r.value !== last) {
                rank++;
                last = r.value;
              }
              return { owner_id: r.id, name: r.name, won_count: 1, won_value: r.value.toFixed(2), rank };
            })
            .slice(0, 10);
        };
        const result = await read();
        expect(result).toMatchObject({ leaderboard_available: true, leaderboard_scope: "all" });
        expect(result.leaderboard).toEqual(expected());
        expect(result.leaderboard.slice(0, 2).map((r: { rank: number }) => r.rank)).toEqual([1, 1]);
        expect((await db.query(rpc, [foreign])).rows[0].d).toBeNull();
        await expectDbError(
          db,
          "select private.crm_dashboard_unranked($1,now()-interval '30 days',now())",
          [org],
          /permission/i,
        );
        await expectDbError(
          db,
          "select private.workspace_ranked_deal_leaderboard($1,now()-interval '30 days',now())",
          [org],
          /permission/i,
        );
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await read()).toMatchObject({
          leaderboard_available: true,
          leaderboard_scope: "team",
          leaderboard: expected(team),
        });
        for (const hidden of ["owner_id", "status", "won_at", "value", "currency"]) {
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal',$3,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role, hidden],
          );
          await db.query("set local role authenticated");
          expect(await read()).toMatchObject({
            leaderboard_available: false,
            leaderboard_scope: null,
            leaderboard: [],
          });
          await db.query("reset role");
          await db.query(
            "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field=$3",
            [org, role, hidden],
          );
          await db.query("set local role authenticated");
        }
        await db.query("reset role");
        await db.query(
          "update role_permissions set scope='own' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect(await read()).toMatchObject({ leaderboard_available: false, leaderboard_scope: null, leaderboard: [] });
        await db.query("reset role");
        await db.query(
          "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("update organization_memberships set team_id=null where organization_id=$1 and user_id=$2", [
          org,
          manager,
        ]);
        await db.query("set local role authenticated");
        expect(await read()).toMatchObject({ leaderboard_available: false, leaderboard_scope: null, leaderboard: [] });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        const empty = (
          await db.query("select crm_dashboard($1,now()-interval '70 days',now()-interval '60 days') d", [org])
        ).rows[0].d;
        expect(empty).toMatchObject({ leaderboard_available: true, leaderboard_scope: "all", leaderboard: [] });
      },
    );
  });
});
