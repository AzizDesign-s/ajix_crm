import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { chartPanels, panelCopyId } from "@/features/dashboard/workspace-widget-layout";
import { dashboardWidgetIds } from "@/features/crm/workspace-dashboard-view";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const none = async () => {};
const as = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const REPORT = "public.crm_report($1,$2,now()-interval '90 days',now()+interval '1 day',$3)";
const added = [
  "revenue_by_month",
  "customer_value",
  "companies_by_industry",
  "product_performance",
  "campaign_performance",
  "department_performance",
  "branch_performance",
  "employee_workload",
];

describe.skipIf(!TEST_DATABASE_URL)("build batch nine", () => {
  it("adds up won deals by month and customer, and counts work per person", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    let company = "",
      currency = "";
    await withSetup(
      async (db) => {
        currency = (await db.query("select currency from public.organizations where id=$1", [org])).rows[0].currency;
        company = (
          await db.query(
            "insert into public.companies(organization_id,name,industry,owner_id) values($1,'QA nine customer','QA nine industry',$2) returning id",
            [org, boss],
          )
        ).rows[0].id;
        const stage = (
          await db.query(
            "select s.id,s.pipeline_id from public.pipeline_stages s where s.organization_id=$1 and s.kind='won' limit 1",
            [org],
          )
        ).rows[0];
        await db.query("select private.allow_workflow('deal_stage')");
        for (const [amount, code] of [
          [1000, currency],
          [500.5, currency],
          [9999, currency === "USD" ? "EUR" : "USD"],
        ])
          await db.query(
            "insert into public.deals(organization_id,name,pipeline_id,stage_id,value,currency,status,won_at,company_id,owner_id) values($1,'QA nine',$2,$3,$4,$5,'won',now(),$6,$7)",
            [org, stage.pipeline_id, stage.id, amount, code, company, boss],
          );
      },
      owner,
      async (db) => {
        for (const report of added)
          expect(Array.isArray((await value(db, REPORT, [org, report, {}])).rows), report).toBe(true);
        const customers = (await value(db, REPORT, [org, "customer_value", {}])).rows;
        const mine = customers.find((row: { label: string }) => row.label === "QA nine customer");
        expect(Number(mine.won_value)).toBe(1500.5);
        const industries = (await value(db, REPORT, [org, "companies_by_industry", {}])).rows;
        expect(industries).toContainEqual(expect.objectContaining({ label: "QA nine industry", count: 1 }));
        const months = (await value(db, REPORT, [org, "revenue_by_month", {}])).rows;
        const won = months.reduce((sum: number, row: { won_value: number }) => sum + Number(row.won_value), 0);
        expect(won).toBeGreaterThanOrEqual(1500.5);
        await expectDbError(db, `select ${REPORT}`, [org, "customer_value", { source_id: company }], /.+/);
        await as(db, outsider);
        for (const report of added)
          await expectDbError(db, `select ${REPORT}`, [org, report, {}], /permission|cannot view/i);
      },
    );
  });

  it("keeps report reminders personal, limited and tied to report access", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    const call = "public.workspace_report_reminders($1,$2,$3,$4,$5,$6)";
    const add = (db: PoolClient, report: string, days: number, frequency = "daily") =>
      value(db, call, [org, "add", null, report, days, frequency]);
    await withSetup(none, owner, async (db) => {
      expect(await add(db, "customer_value", 30)).toEqual({ status: "ok" });
      expect(await add(db, "customer_value", 30, "weekly")).toEqual({ status: "ok" });
      const list = await value(db, call, [org, "list", null, null, null, null]);
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ report: "customer_value", days: 30, frequency: "weekly" });
      await expectDbError(db, `select ${call}`, [org, "add", null, "unknown", 30, "daily"], /invalid/i);
      await expectDbError(db, `select ${call}`, [org, "add", null, "pipeline", 30, "hourly"], /invalid/i);
      await expectDbError(db, "select public.emit_workspace_report_reminders(5)", [], /permission/i);
      await as(db, outsider);
      await expectDbError(db, `select ${call}`, [org, "list", null, null, null, null], /permission/i);
      await db.query("reset role");
      const due = "update private.workspace_report_reminders set next_on=current_date-3 where id=$1";
      await db.query(due, [list[0].id]);
      await db.query("select public.emit_workspace_report_reminders(500)");
      await db.query("select public.emit_workspace_report_reminders(500)");
      const told = await db.query(
        "select user_id,link from public.notifications where organization_id=$1 and type='report.reminder'",
        [org],
      );
      expect(told.rows).toEqual([{ user_id: boss, link: "/app/reports?report=customer_value&range=30" }]);
      await db.query("set local role authenticated");
      await as(db, boss);
      expect(await value(db, call, [org, "remove", list[0].id, null, null, null])).toEqual({ status: "ok" });
      expect(await value(db, call, [org, "remove", list[0].id, null, null, null])).toEqual({ status: "unavailable" });
    });
  });

  it("stores conditions, unit, grouping and columns in a saved view and refuses anything else", async () => {
    const org = await orgId("falcon-interiors");
    const save = "public.workspace_saved_list_view($1,'companies','save',$2)";
    const base = { sort: "name", direction: "asc", filters: {} };
    const full = {
      ...base,
      rules: { m: "all", g: [{ m: "any", r: [["industry", "contains", "تصميم"]] }] },
      unit: "team:50000000-0000-4000-8000-000000000001",
      group: "industry",
      columns: { order: ["segment", "industry"], hidden: ["owner_name"], density: "compact" },
    };
    await withSetup(none, owner, async (db) => {
      for (const view of [base, full]) {
        await db.query(`select ${save}`, [org, view]);
        expect(await value(db, "public.workspace_saved_list_view($1,'companies','read')", [org])).toEqual(view);
      }
      for (const extra of [
        { rules: { m: "all", g: [] } },
        { rules: { m: "all", g: [{ m: "all", r: [["industry", "contains", 5]] }] } },
        { unit: "team:all" },
        { group: "Industry; drop" },
        { columns: { order: [], hidden: [] } },
        { note: "private" },
      ])
        await expectDbError(db, `select ${save}`, [org, { ...base, ...extra }], /.+/);
    });
  });

  it("sets company and product columns for the workspace and a role, with verified managers only", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      boss = await userId("owner@falcon.dev");
    const call = "public.workspace_record_table_default($1,$2,$3,$4,$5)";
    const layout = { order: ["segment", "industry"], hidden: ["owner_name"], density: "compact" };
    await withSetup(none, owner, async (db) => {
      const role = (
        await db.query("select role_id from public.organization_memberships where organization_id=$1 and user_id=$2", [
          org,
          sara,
        ])
      ).rows[0].role_id;
      await db.query(`select ${call}`, [org, "companies", "save", null, layout]);
      await db.query(`select ${call}`, [org, "companies", "save", role, { ...layout, density: "spacious" }]);
      const read = await value(db, call, [org, "companies", "read", null, null]);
      expect(read.workspace).toEqual(layout);
      expect(read.roles).toContainEqual(expect.objectContaining({ id: role, hasDefault: true }));
      await expectDbError(
        db,
        `select ${call}`,
        [org, "products", "save", null, { ...layout, order: ["cost"] }],
        /invalid/i,
      );
      await as(db, sara);
      expect((await value(db, call, [org, "companies", "read", null, null])).layout.density).toBe("spacious");
      await expectDbError(db, `select ${call}`, [org, "companies", "save", null, layout], /permission/i);
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: boss, role: "authenticated", aal: "aal1" }),
      ]);
      await expectDbError(db, `select ${call}`, [org, "companies", "clear", null, null], /permission/i);
      await as(db, boss);
      await db.query(`select ${call}`, [org, "companies", "clear", null, null]);
      expect((await value(db, call, [org, "companies", "read", null, null])).workspace).toBeNull();
    });
  });

  it("accepts a dashboard with every panel, a copy of each chart and its options", async () => {
    const org = await orgId("falcon-interiors");
    const save = "public.workspace_dashboard_preference($1,'save',$2)";
    const read = "public.workspace_dashboard_preference($1,'read')";
    await withSetup(none, owner, async (db) => {
      const layout = {
        order: [...dashboardWidgetIds, ...Object.keys(chartPanels).map((id) => panelCopyId(id)!)],
        hidden: [],
        options: { "pipeline~2": { title: "قيمة المراحل", chart: "donut", legend: false } },
      };
      await db.query(`select ${save}`, [org, layout]);
      expect(await value(db, read, [org])).toEqual(layout);
      for (const extra of [
        { order: ["agenda~2"] },
        { options: { pipeline: { chart: "pie" } } },
        { options: { pipeline: { title: "x".repeat(61) } } },
        { options: { pipeline: { sql: "x" } } },
      ])
        await expectDbError(db, `select ${save}`, [org, { order: [], hidden: [], ...extra }], /.+/);
    });
  });
});
