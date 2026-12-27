import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_hidden_source_report_qa" ||
    Boolean(target.search),
)("lead source report field privacy", () => {
  for (const [field, access] of [
    ["source_id", "hidden"],
    ["source", "hidden"],
    ["source_key", "hidden"],
    ["source_name", "hidden"],
    ["source_id", "read"],
  ] as const) {
    it(`applies saved ${field}:${access} to group, predicate, and dashboard without suppressing independent counts`, async () => {
      const [org, foreign, owner, actor] = await Promise.all([
        orgId("falcon-interiors"),
        orgId("oasis-realty"),
        userId("owner@falcon.dev"),
        userId("sara@falcon.dev"),
      ]);
      let lead = "",
        source = "";
      const label = "Synthetic source visibility QA";
      await withSetup(
        async (db) => {
          await db.query("update public.automation_workflows set is_active=false");
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select m.organization_id,m.role_id,p.key,'own'::public.record_scope from public.organization_memberships m cross join unnest(array['leads.read','reports.read','dashboard.read']) p(key) where m.organization_id=$1 and m.user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor],
          );
          const role = (
            await db.query(
              "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
              [org, actor],
            )
          ).rows[0].role_id;
          source = (
            await db.query(
              "insert into public.lead_sources(organization_id,key,name) values($1,'synthetic_source_visibility_qa',$2) returning id",
              [org, label],
            )
          ).rows[0].id;
          lead = (
            await db.query(
              "insert into public.leads(organization_id,first_name,status_id,owner_id,source_id) select $1,'Synthetic own source lead',id,$2,$3 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
              [org, actor, source],
            )
          ).rows[0].id;
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id,source_id) select $1,'Synthetic peer source lead',id,$2,$3 from public.lead_statuses where organization_id=$1 and category='open' limit 1",
            [org, owner, source],
          );
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
          ]);
          await db.query("select public.save_field_permissions($1,$2,$3)", [
            org,
            role,
            JSON.stringify([{ entity: "lead", field, access }]),
          ]);
          await db.query("reset role");
          await db.query("select set_config('request.jwt.claims','{}',true)");
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const sql = "select public.crm_report($1,$2,now()-interval '1 day',now()+interval '1 day',$3) data";
          const report = async (kind: string, filters: object = {}) =>
            (await db.query(sql, [org, kind, JSON.stringify(filters)])).rows[0].data;
          const sourceCount = (data: { rows: Record<string, unknown>[] }, key: string) =>
            data.rows.reduce((n, r) => n + Number(r[key]), 0);
          const raw = await db.query("select source_id from public.leads where organization_id=$1 and id=$2", [
            org,
            lead,
          ]);
          const dash = (
            await db.query("select public.crm_dashboard($1,now()-interval '1 day',now()+interval '1 day') data", [org])
          ).rows[0].data;
          if (access === "hidden") {
            expect(raw.rows).toEqual([]);
            await expectDbError(db, sql, [org, "lead_sources", "{}"], /source report|permission/i);
            for (const kind of ["leads_by_status", "conversion"])
              await expectDbError(
                db,
                sql,
                [org, kind, JSON.stringify({ source_id: source })],
                /source report|permission/i,
              );
            expect(dash.lead_sources).toEqual([]);
          } else {
            expect(raw.rows).toEqual([{ source_id: source }]);
            expect((await report("lead_sources")).rows).toContainEqual(expect.objectContaining({ label, count: 1 }));
            expect(sourceCount(await report("leads_by_status", { source_id: source }), "count")).toBe(1);
            expect(sourceCount(await report("conversion", { source_id: source }), "created")).toBe(1);
            expect(dash.lead_sources).toContainEqual(expect.objectContaining({ name: label, count: 1 }));
          }
          expect(sourceCount(await report("leads_by_status"), "count")).toBeGreaterThanOrEqual(1);
          expect(sourceCount(await report("conversion"), "created")).toBeGreaterThanOrEqual(1);
          expect(await report("activities", { source_id: source })).toMatchObject({ report: "activities" });
          expect(dash.leads.total).toBeGreaterThanOrEqual(1);
          await expectDbError(db, sql, [foreign, "lead_sources", "{}"], /permission|cannot view|access/i);
        },
      );
    });
  }
});
