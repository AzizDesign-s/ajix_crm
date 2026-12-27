import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_dashboard_dependencies_qa" ||
    Boolean(target.search),
)("workspace dashboard deal dependency permissions", () => {
  const cases = [
    {
      field: "currency",
      hidden: ["won_value", "pipeline_value", "weighted_value"],
      retained: ["active", "won", "lost"],
      hideTrend: true,
      hideStage: false,
    },
    {
      field: "status",
      hidden: ["active", "won", "lost", "won_value", "pipeline_value", "weighted_value"],
      retained: [],
      hideTrend: true,
      hideStage: true,
    },
    {
      field: "won_at",
      hidden: ["won", "won_value"],
      retained: ["active", "lost", "pipeline_value", "weighted_value"],
      hideTrend: true,
      hideStage: false,
    },
    {
      field: "lost_at",
      hidden: ["lost"],
      retained: ["active", "won", "won_value", "pipeline_value", "weighted_value"],
      hideTrend: false,
      hideStage: false,
    },
    {
      field: "stage_id",
      hidden: ["weighted_value"],
      retained: ["active", "won", "lost", "won_value", "pipeline_value"],
      hideTrend: false,
      hideStage: true,
    },
    {
      field: "probability",
      hidden: ["weighted_value"],
      retained: ["active", "won", "lost", "won_value", "pipeline_value"],
      hideTrend: false,
      hideStage: false,
    },
  ];
  for (const row of cases) {
    for (const access of ["hidden", "read"] as const) {
      it(`respects ${row.field}:${access} and preserves independently permitted metrics`, async () => {
        const [org, actor, owner, foreign] = await Promise.all([
          orgId("falcon-interiors"),
          userId("sara@falcon.dev"),
          userId("owner@falcon.dev"),
          orgId("oasis-realty"),
        ]);
        await withSetup(
          async (db) => {
            const role = (
              await db.query(
                "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
                [org, actor],
              )
            ).rows[0].role_id;
            await db.query("set local role authenticated");
            await db.query("select set_config('request.jwt.claims',$1,true)", [
              JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
            ]);
            await db.query("select public.save_field_permissions($1,$2,$3)", [
              org,
              role,
              JSON.stringify([{ entity: "deal", field: row.field, access }]),
            ]);
            await db.query("reset role");
            await db.query("select set_config('request.jwt.claims','{}',true)");
          },
          { email: "sara@falcon.dev" },
          async (db) => {
            const dashboard = async (id: string) =>
              (await db.query("select public.crm_dashboard($1,now()-interval '90 days',now()) data", [id])).rows[0]
                .data;
            const data = await dashboard(org);
            expect(data.leads).toHaveProperty("total");
            expect(data.activities).toHaveProperty("upcoming");
            for (const key of row.retained) expect(data.deals).toHaveProperty(key);
            for (const key of row.hidden) {
              if (access === "hidden") expect(data.deals).not.toHaveProperty(key);
              else expect(data.deals).toHaveProperty(key);
            }
            if (access === "hidden" && row.hideTrend) expect(data.won_trend).toEqual([]);
            if (access === "hidden" && row.hideStage) expect(data.pipeline_by_stage).toEqual([]);
            if (access === "hidden" && row.field === "currency") {
              expect(data.pipeline_by_stage.every((stage: Record<string, unknown>) => !("value" in stage))).toBe(true);
            }
            // Named account settings may select only currently permitted presentation widgets.
            const save = async (widget: string) =>
              (
                await db.query("select public.workspace_named_dashboard_layout($1,'save',null,$2,$3) data", [
                  org,
                  `QA ${widget}`,
                  JSON.stringify({ order: [widget], hidden: [] }),
                ])
              ).rows[0].data;
            const allowed = access === "read";
            const visibleDealMetrics = allowed || row.field !== "status";
            const visiblePipeline = allowed || !["currency", "status", "stage_id"].includes(row.field);
            const visibleWon = allowed || !["currency", "status", "won_at"].includes(row.field);
            expect(await save("deal-metrics")).toEqual({ status: visibleDealMetrics ? "ok" : "unavailable" });
            expect(await save("pipeline")).toEqual({ status: visiblePipeline ? "ok" : "unavailable" });
            expect(await save("won-trend")).toEqual({ status: visibleWon ? "ok" : "unavailable" });
            expect(await dashboard(foreign)).toBeNull();
          },
        );
      });
    }
  }
});
