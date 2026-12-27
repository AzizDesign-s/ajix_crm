import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated team lifecycle", () => {
  it("preserves history, blocks active assignments and protects archive/restore revision", async () => {
    const [org, other, staff] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("rahul@falcon.dev"),
    ]);
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const query = "select public.workspace_team_lifecycle($1,$2,$3,$4,$5,$6) v";
        const create = async (name: string) =>
          (await db.query(query, [org, "create", null, null, name, "QA"])).rows[0].v;
        expect(await create("QA rollback team")).toEqual({ status: "saved" });
        expect(await create("QA rollback team")).toEqual({ status: "duplicate" });
        const team = (
          await db.query("select id from teams where organization_id=$1 and name='QA rollback team'", [org])
        ).rows[0].id;
        const state = async () =>
          (
            await db.query(
              "select name,description,archived_at,updated_at::text stamp from teams where organization_id=$1 and id=$2",
              [org, team],
            )
          ).rows[0];
        const change = async (
          operation: string,
          expected: string,
          name: string | null = null,
          description: string | null = null,
        ) => (await db.query(query, [org, operation, team, expected, name, description])).rows[0].v;
        expect(await change("edit", (await state()).stamp, "QA renamed team", "Description")).toEqual({
          status: "saved",
        });
        expect(await change("archive", "2000-01-01T00:00:00Z")).toEqual({ status: "stale" });
        await db.query("reset role");
        await db.query("update organization_memberships set team_id=$1 where organization_id=$2 and user_id=$3", [
          team,
          org,
          staff,
        ]);
        await db.query("set local role authenticated");
        expect(await change("archive", (await state()).stamp)).toEqual({ status: "in_use" });
        await db.query("reset role");
        await db.query("update organization_memberships set team_id=null where organization_id=$1 and user_id=$2", [
          org,
          staff,
        ]);
        await db.query("set local role authenticated");
        await db.query("reset role");
        const invite = (
          await db.query(
            "insert into invitations(kind,organization_id,email,role_id,team_id,token_hash) select 'organization',$1,'qa-team-archive@example.test',role_id,$2,'qa-team-archive-rollback-hash' from organization_memberships where organization_id=$1 and user_id=$3 returning id",
            [org, team, staff],
          )
        ).rows[0].id;
        await db.query("set local role authenticated");
        expect(await change("archive", (await state()).stamp)).toEqual({ status: "in_use" });
        await db.query("reset role");
        await db.query("update invitations set status='revoked' where id=$1", [invite]);
        await db.query(
          "insert into private.workspace_team_sales_targets(organization_id,team_id,month_start,currency,target) select $1,$2,p.month_start,p.currency,100 from private.workspace_sales_target_period($1) p",
          [org, team],
        );
        await db.query("set local role authenticated");
        expect(await change("archive", (await state()).stamp)).toEqual({ status: "target_in_use" });
        await db.query("reset role");
        await db.query(
          "update private.workspace_team_sales_targets set month_start=(month_start-interval '1 month')::date where organization_id=$1 and team_id=$2",
          [org, team],
        );
        await db.query("set local role authenticated");
        expect(await change("archive", (await state()).stamp)).toEqual({ status: "saved" });
        expect((await state()).archived_at).not.toBeNull();
        expect((await state()).name).toBe("QA renamed team");
        await db.query("reset role");
        await expectDbError(
          db,
          "update organization_memberships set team_id=$1 where organization_id=$2 and user_id=$3",
          [team, org, staff],
          /archived|unavailable|permission/i,
        );
        expect(
          (
            await db.query(
              "select count(*)::int n from private.workspace_team_sales_targets where organization_id=$1 and team_id=$2",
              [org, team],
            )
          ).rows[0].n,
        ).toBe(1);
        await expectDbError(
          db,
          "update private.workspace_team_sales_targets set target=200 where organization_id=$1 and team_id=$2",
          [org, team],
          /archived|unavailable|permission/i,
        );
        await expectDbError(
          db,
          "update invitations set status='pending' where id=$1",
          [invite],
          /archived|unavailable|permission/i,
        );
        await db.query("set local role authenticated");
        await expectDbError(db, "delete from teams where id=$1", [team], /permission/i);
        await expectDbError(
          db,
          query,
          [other, "archive", team, (await state()).stamp, null, null],
          /permission|forbidden/i,
        );
        expect(await change("restore", (await state()).stamp)).toEqual({ status: "saved" });
        expect((await state()).archived_at).toBeNull();
      },
    );
  });
});
