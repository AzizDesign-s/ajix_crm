import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const call = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const act = (db: PoolClient, sub: string, aal = "aal2") =>
  db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub, role: "authenticated", aal })]);
const PRESET = "public.workspace_presets($1,$2,$3,$4,$5)";
const view = { sort: "created_at", direction: "desc", filters: { priority: "high" } };

describe.skipIf(!TEST_DATABASE_URL)("build batch six", () => {
  it("shares a copy of a view, keeps choices personal and respects the audience", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    let team = "";
    await withSetup(
      async (db) => {
        team = (
          await db.query("insert into public.teams(organization_id,name) values($1,'QA other team') returning id", [
            org,
          ])
        ).rows[0].id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        for (const name of ["QA first", "QA second"])
          await call(db, "public.workspace_named_list_view($1,'leads','save',null,$2,$3)", [org, name, view]);
        const own = (await call(db, PRESET, [org, "leads", "list", null, null])).own.filter((r: { name: string }) =>
          r.name.startsWith("QA "),
        );
        expect(own).toHaveLength(2);
        const [first, second] = own;
        for (const id of [first.id, second.id])
          expect(await call(db, PRESET, [org, "leads", "default", id, null])).toEqual({ status: "ok" });
        await call(db, PRESET, [org, "leads", "pin", first.id, null]);
        let rows = (await call(db, PRESET, [org, "leads", "list", null, null])).own;
        expect(rows.filter((r: { is_default: boolean }) => r.is_default).map((r: { id: string }) => r.id)).toEqual([
          second.id,
        ]);
        expect(rows.find((r: { id: string }) => r.id === first.id).is_pinned).toBe(true);
        expect(await call(db, PRESET, [org, "leads", "load_default", null, null])).toEqual({ status: "ok", view });

        expect(
          await call(db, PRESET, [org, "leads", "share", first.id, { audience: "organization", target: null }]),
        ).toEqual({ status: "ok" });
        expect(
          await call(db, PRESET, [org, "leads", "share", first.id, { audience: "organization", target: null }]),
        ).toEqual({ status: "duplicate" });
        expect(await call(db, PRESET, [org, "leads", "share", second.id, { audience: "team", target: team }])).toEqual({
          status: "ok",
        });
        await expectDbError(
          db,
          `select ${PRESET}`,
          [org, "leads", "share", second.id, { audience: "team", target: org }],
          /choose who/i,
        );
        const shared = (await call(db, PRESET, [org, "leads", "list", null, null])).shared;
        const hidden = shared.find((r: { audience: string }) => r.audience === "team").id;

        // Removing the personal original leaves the shared copy; its default choice disappears with it.
        await call(db, "public.workspace_named_list_view($1,'leads','delete',$2,null,null)", [org, second.id]);
        expect(await call(db, PRESET, [org, "leads", "load_default", null, null])).toEqual({ status: "none" });

        await act(db, sara);
        const seen = await call(db, PRESET, [org, "leads", "list", null, null]);
        expect(seen.can_share).toBe(false);
        expect(seen.teams).toBeNull();
        expect(seen.own).toEqual([]);
        expect(seen.shared.map((r: { name: string }) => r.name)).toEqual(["QA first"]);
        expect(seen.shared[0]).toMatchObject({ is_default: false, is_pinned: false });
        expect(await call(db, PRESET, [org, "leads", "load", hidden, null])).toEqual({ status: "unavailable" });
        expect(await call(db, PRESET, [org, "leads", "load", first.id, null])).toEqual({ status: "unavailable" });
        await expectDbError(db, `select ${PRESET}`, [org, "leads", "unshare", seen.shared[0].id, null], /permission/i);
        await act(db, foreign);
        await expectDbError(db, `select ${PRESET}`, [org, "leads", "list", null, null], /permission/i);

        await act(db, owner, "aal1");
        await expectDbError(
          db,
          `select ${PRESET}`,
          [org, "leads", "share", first.id, { audience: "organization" }],
          /permission/i,
        );
        await act(db, owner);
        rows = (await call(db, PRESET, [org, "leads", "list", null, null])).shared;
        for (const row of rows)
          expect(await call(db, PRESET, [org, "leads", "unshare", row.id, null])).toEqual({ status: "ok" });
      },
    );
  });

  it("shares report settings only when they are supported", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const share = (settings: object) =>
          call(db, PRESET, [org, "reports", "share", null, { audience: "organization", name: "QA report", settings }]);
        for (const bad of [
          { report: "payroll", days: 30 },
          { report: "won_lost", days: 31 },
          { report: "pipeline", from: "2026-01-01", to: "2026-01-31" },
          { report: "won_lost", from: "2026-02-30", to: "2026-03-01" },
        ])
          expect(await share(bad)).toEqual({ status: "unavailable" });
        expect(await share({ report: "won_lost", from: "2026-01-01", to: "2026-01-31" })).toEqual({ status: "ok" });
        const { shared } = await call(db, PRESET, [org, "reports", "list", null, null]);
        expect(shared.find((r: { name: string }) => r.name === "QA report").settings.report).toBe("won_lost");
      },
    );
  });

  it("measures goals exactly and keeps other people's goals private", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const set = (goal: object) => call(db, "public.set_workspace_goal($1,$2)", [org, goal]);
        const start = await call(db, "public.workspace_goals($1)", [org]);
        expect(start.can_set).toBe(true);
        const pipeline = start.options.pipeline[0].id;
        const saraMember = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].id;
        const lead = { metric: "leads", period: "year", scope: "organization", target: "40" };
        expect(await set(lead)).toBe("saved");
        expect(await set(lead)).toBe("unchanged");
        expect(await set({ ...lead, target: "50" })).toBe("saved");
        expect(
          await set({ metric: "revenue", period: "year", scope: "pipeline", ref: pipeline, target: "1000.50" }),
        ).toBe("saved");
        expect(
          await set({ metric: "deals_won", period: "month", scope: "employee", ref: saraMember, target: "3" }),
        ).toBe("saved");
        for (const bad of [
          { ...lead, target: "1.5" },
          { ...lead, target: "0" },
          { ...lead, metric: "revenue" },
          { metric: "leads", period: "month", scope: "pipeline", ref: pipeline, target: "4" },
          { metric: "revenue", period: "month", scope: "employee", ref: saraMember, target: "4" },
        ])
          await expectDbError(db, "select public.set_workspace_goal($1,$2)", [org, bad], /goal|target|pipeline/i);

        const { rows } = await call(db, "public.workspace_goals($1)", [org]);
        const leads = rows.find((r: { metric: string; scope: string }) => r.metric === "leads");
        const direct = (
          await db.query(
            "select count(*)::int n from public.leads l where organization_id=$1 and deleted_at is null and created_at>=($2::date::timestamp at time zone 'Asia/Dubai') and created_at<=now()",
            [org, leads.starts_on],
          )
        ).rows[0].n;
        expect(leads.target).toBe("50.00");
        expect(Number(leads.achieved)).toBe(direct);
        const revenue = rows.find((r: { metric: string }) => r.metric === "revenue");
        const won = (
          await db.query(
            "select coalesce(sum(value),0)::float n from public.deals where organization_id=$1 and deleted_at is null and status='won' and pipeline_id=$2 and currency=$3 and won_at>=($4::date::timestamp at time zone 'Asia/Dubai') and won_at<=now()",
            [org, pipeline, revenue.currency, revenue.starts_on],
          )
        ).rows[0].n;
        expect(Number(revenue.achieved)).toBeCloseTo(won, 2);

        await act(db, sara);
        const mine = await call(db, "public.workspace_goals($1)", [org]);
        expect(mine.can_set).toBe(false);
        expect(mine.options).toBeUndefined();
        expect(mine.rows.some((r: { mine: boolean }) => r.mine)).toBe(true);
        await expectDbError(db, "select public.set_workspace_goal($1,$2)", [org, lead], /permission/i);
        await expectDbError(db, "select public.remove_workspace_goal($1,$2)", [org, leads.id], /permission/i);
        await expectDbError(db, "select public.workspace_target_allocation($1)", [org], /permission/i);
        await act(db, foreign);
        await expectDbError(db, "select public.workspace_goals($1)", [org], /permission/i);
        await expectDbError(db, "select public.workspace_target_allocation($1)", [org], /permission/i);
        await act(db, owner, "aal1");
        await expectDbError(db, "select public.set_workspace_goal($1,$2)", [org, lead], /permission/i);
        await act(db, owner);
        expect(await call(db, "public.remove_workspace_goal($1,$2)", [org, leads.id])).toBe("removed");
        expect(await call(db, "public.remove_workspace_goal($1,$2)", [org, leads.id])).toBe("missing");
      },
    );
  });

  it("adds up this month's targets by level", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    await withSetup(
      async (db) => {
        const b = (await db.query("select * from private.workspace_sales_target_period($1)", [org])).rows[0];
        await db.query(
          "delete from private.workspace_personal_sales_targets s using public.organization_memberships m where m.id=s.membership_id and m.organization_id=$1",
          [org],
        );
        await db.query(
          "insert into private.workspace_personal_sales_targets(membership_id,month_start,currency,target,configured_by) select id,$3,$4,250.25,$5 from public.organization_memberships where organization_id=$1 and user_id=$2",
          [org, sara, b.month_start, b.currency, owner],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const data = await call(db, "public.workspace_target_allocation($1)", [org]);
        expect(data.employees).toBe("250.25");
        for (const row of data.rows) expect(row.target !== null || Number(row.employees) > 0).toBe(true);
      },
    );
  });
});
