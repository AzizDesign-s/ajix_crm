import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const opted = process.env.AJIX_DISPOSABLE_SCOPED_REPORTS === "1";
if (
  opted &&
  (!url ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    !url.port ||
    url.search ||
    url.hash ||
    !/^\/(ajix_scoped_reports_qa|ajix_hidden_source_report_qa|test[_a-z0-9-]*)$/.test(url.pathname))
)
  throw Error("Use an isolated loopback scoped Reports test database.");
afterAll(closePool);
describe.skipIf(!opted)("scoped Data API report without raw table SELECT", () => {
  it.each(["own", "team"] as const)("respects %s scope, tenant identity and hidden values", async (scope) => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      teammate = await userId("rahul@falcon.dev"),
      outsider = await userId("manager@falcon.dev");
    let expected = 0;
    await withSetup(
      async (db) => {
        const team = (
          await db.query("insert into public.teams(organization_id,name) values($1,'QA report team') returning id", [
            org,
          ])
        ).rows[0]?.id;
        await db.query(
          "update public.organization_memberships set team_id=$1 where organization_id=$2 and user_id=any($3::uuid[])",
          [team, org, [actor, teammate]],
        );
        await db.query(
          "update public.organization_memberships set team_id=null where organization_id=$1 and user_id=$2",
          [org, outsider],
        );
        await db.query("update public.profiles set full_name=null where id=$1", [teammate]);
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0]?.role_id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,key,$3::public.record_scope from public.permissions where key in ('reports.read','leads.read','deals.read','activities.read') on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, role, scope],
        );
        const status = (await db.query("select id from public.lead_statuses where organization_id=$1 limit 1", [org]))
          .rows[0]?.id;
        for (const owner of [actor, teammate, outsider])
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id) values($1,'Synthetic report row',$2,$3)",
            [org, status, owner],
          );
        expected = (
          await db.query(
            "select count(*)::int as n from public.leads where organization_id=$1 and deleted_at is null and owner_id=any($2::uuid[]) and created_at between now()-interval '90 days' and now()",
            [org, scope === "own" ? [actor] : [actor, teammate]],
          )
        ).rows[0]?.n;
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','value','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query(
          "revoke select on public.leads,public.deals,public.quotations,public.activities,public.quotation_versions,public.profiles from authenticated",
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const sql = "select public.crm_report($1,$2,now()-interval '90 days',now(),$3) as result";
        await expectDbError(db, "select id from public.leads limit 1", [], /permission/i);
        const out = (await db.query(sql, [org, "conversion", {}])).rows[0]?.result;
        expect(out.report).toBe("conversion");
        expect((out.rows as { created: number }[]).reduce((sum, row) => sum + row.created, 0)).toBe(expected);
        expect(expected).toBeGreaterThan(0);
        expect(
          (await db.query(sql, [org, "leads_by_status", { owner_id: outsider }])).rows[0]?.result.rows.every(
            (row: { count: number }) => row.count === 0,
          ),
        ).toBe(true);
        await expectDbError(db, sql, [other, "conversion", {}], /access to reports/i);
        await expectDbError(db, sql, [org, "team_performance", {}], /monetary reports/i);
        await expectDbError(db, sql, [org, "pipeline", {}], /monetary reports/i);
        await expectDbError(db, sql, [org, "conversion", { owner_id: "not-a-guid" }], /invalid report filters/i);
      },
    );
  });

  it("retains the existing aggregate response shape for all ten reports without raw read grants", async () => {
    const org = await orgId("falcon-interiors");
    const reports = [
      "leads_by_status",
      "lead_sources",
      "conversion",
      "pipeline",
      "won_lost",
      "sales_performance",
      "forecast",
      "quotations",
      "activities",
      "team_performance",
    ];
    await withSetup(
      async (db) => {
        await db.query(
          "revoke select on public.leads,public.deals,public.quotations,public.activities,public.quotation_versions,public.profiles,public.lead_statuses,public.lead_sources,public.pipelines,public.pipeline_stages,public.organization_memberships from authenticated",
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        for (const report of reports) {
          const result = (
            await db.query("select public.crm_report($1,$2,now()-interval '90 days',now(),'{}') as result", [
              org,
              report,
            ])
          ).rows[0]?.result;
          expect(result?.report).toBe(report);
          expect(Array.isArray(result.rows)).toBe(true);
          expect(JSON.stringify(result)).not.toContain("@falcon.dev");
        }
        await expectDbError(
          db,
          "select public.crm_report($1,'pipeline',now()-interval '367 days',now(),'{}')",
          [org],
          /invalid reporting range/i,
        );
      },
    );
  });

  it("does not list teammates outside the report's owner scope or use email as a fallback", async () => {
    const org = await orgId("falcon-interiors"),
      actor = await userId("sara@falcon.dev"),
      mate = await userId("rahul@falcon.dev"),
      other = await userId("manager@falcon.dev");
    await withSetup(
      async (db) => {
        const team = (
          await db.query("insert into public.teams(organization_id,name) values($1,'QA report owners') returning id", [
            org,
          ])
        ).rows[0]?.id;
        await db.query(
          "update public.organization_memberships set team_id=$1 where organization_id=$2 and user_id=any($3::uuid[])",
          [team, org, [actor, mate]],
        );
        await db.query(
          "update public.organization_memberships set team_id=null where organization_id=$1 and user_id=$2",
          [org, other],
        );
        await db.query(
          "update public.profiles set full_name=case when id=$1 then 'QA visible actor' when id=$2 then null else 'QA out-of-scope identity' end where id=any($3::uuid[])",
          [actor, mate, [actor, mate, other]],
        );
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0]?.role_id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,key,'team'::public.record_scope from public.permissions where key in ('reports.read','leads.read','deals.read','activities.read') on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, role],
        );
        await db.query(
          "revoke select on public.organization_memberships,public.profiles,public.leads,public.deals,public.activities from authenticated",
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const result = (
          await db.query(
            "select public.crm_report($1,'team_performance',now()-interval '90 days',now(),'{}') as result",
            [org],
          )
        ).rows[0]?.result;
        expect((result.rows as { label: string }[]).map((row) => row.label).sort()).toEqual([
          "QA visible actor",
          "Unnamed member",
        ]);
      },
    );
  });
});
