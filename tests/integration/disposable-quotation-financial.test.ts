import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_QUOTATION_FINANCE === "1" &&
  target?.hostname === "127.0.0.1" &&
  (target.port === "55439" || process.env.GITHUB_ACTIONS === "true") &&
  target.pathname === "/ajix_quotation_financial_v2_qa" &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("quotation finances in disposable PostgreSQL", () => {
  for (const access of ["hidden", "read"] as const) {
    it(`enforces explicit ${access} pricing without losing scoped quotation summaries`, async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("sara@falcon.dev");
      let quote = "";
      await withSetup(
        async (db) => {
          await db.query(
            `
          insert into public.role_permissions(organization_id,role_id,permission_key,scope)
          select m.organization_id,m.role_id,p.key,'own'::public.record_scope
          from public.organization_memberships m cross join unnest(array['quotations.read','quotations.create','quotations.update','reports.read']) as p(key)
          where m.organization_id=$1 and m.user_id=$2
          on conflict(role_id,permission_key) do update set scope=excluded.scope
        `,
            [org, actor],
          );
          await db.query(
            `
          insert into public.field_permissions(organization_id,role_id,entity,field,access)
          select organization_id,role_id,'quotation','pricing',$3
          from public.organization_memberships where organization_id=$1 and user_id=$2
          on conflict(role_id,entity,field) do update set access=excluded.access
        `,
            [org, actor, access],
          );
          quote =
            (
              await db.query<{ id: string }>(
                "insert into public.quotations(organization_id,quote_number,title,owner_id) values($1,'Q-FIN-QA','Internal draft label',$2) returning id",
                [org, actor],
              )
            ).rows[0]?.id ?? "";
          if (!quote) throw Error("Quotation fixture missing");
          await db.query(
            "insert into public.quotation_versions(organization_id,quotation_id,version_no,total) values($1,$2,1,150)",
            [org, quote],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const raw = await db.query(
            "select total from public.quotation_versions where organization_id=$1 and quotation_id=$2",
            [org, quote],
          );
          expect(raw.rowCount).toBe(access === "hidden" ? 0 : 1);
          const { rows } = await db.query("select public.workspace_quotation_summary($1,0,10,'Q-FIN-QA') as result", [
            org,
          ]);
          expect(rows[0]?.result.rows[0]).toMatchObject({ quote_number: "Q-FIN-QA" });
          expect(rows[0]?.result.rows[0]).not.toHaveProperty("total");
          const report = "select public.crm_report($1,'quotations',now()-interval '7 days',now())";
          if (access === "hidden") {
            await expectDbError(db, report, [org], /cannot view this quotation report/i);
            await expectDbError(db, "select public.submit_quotation($1)", [quote], /permission/i);
          } else {
            expect((await db.query(report, [org])).rowCount).toBe(1);
          }
          await expectDbError(db, "select public.create_quotation($1,'{}')", [org], /permission/i);
          await expectDbError(db, "select public.save_quotation_draft($1,'{}')", [quote], /permission/i);
          await expectDbError(db, "select public.create_quotation_revision($1)", [quote], /permission/i);
          await expectDbError(db, "select public.duplicate_quotation($1)", [quote], /permission/i);
          await expectDbError(db, "select public.workspace_quotation_summary($1)", [foreign], /permission/i);
        },
      );
    });
  }
});
