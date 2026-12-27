import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  process.env.AJIX_DISPOSABLE_FORECAST === "1" &&
  target &&
  target.hostname === "127.0.0.1" &&
  ["/ajix_currency_forecast_qa", "/ajix_forecast_field_scope_qa"].includes(target.pathname) &&
  !target.search,
);
afterAll(closePool);
describe.skipIf(!enabled)("disposable workspace forecast", () => {
  it("keeps scoped cross-currency amounts separate and denies hidden fields", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,p.permission,p.scope::public.record_scope from public.organization_memberships cross join (values ('reports.read','all'),('deals.read','own')) p(permission,scope) where organization_id=$1 and user_id=$2 on conflict (role_id,permission_key) do update set scope=excluded.scope",
          [org, actor],
        );
        await db.query(
          `insert into public.deals(organization_id,name,pipeline_id,stage_id,value,currency,probability,expected_close_date,owner_id)
      select $1, x.label,s.pipeline_id,s.id,x.val,x.currency,x.prob,(now() at time zone 'Asia/Dubai')::date+1,x.owner
      from (select id,pipeline_id from public.pipeline_stages where organization_id=$1 and kind='open' limit 1) s
      cross join (values ('QA AED equivalent',100,'XTS',50,$2::uuid),('QA USD equivalent',200,'XXX',25,$2::uuid),('QA excluded peer',900,'XTS',100,$3::uuid)) x(label,val,currency,prob,owner)`,
          [org, actor, peer],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const sql = "select public.workspace_currency_forecast($1,(now() at time zone 'Asia/Dubai')::date,30) result";
        const rows = (await db.query(sql, [org])).rows[0]?.result as { currency: string }[];
        expect(rows.filter((row) => ["XTS", "XXX"].includes(row.currency))).toEqual([
          { currency: "XTS", bucket: "period", count: 1, pipeline_value: 100, weighted_value: 50 },
          { currency: "XXX", bucket: "period", count: 1, pipeline_value: 200, weighted_value: 50 },
        ]);
        await expectDbError(db, sql, [foreign], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'deal','probability','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict (role_id,entity,field) do update set access='hidden'",
          [org, actor],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, sql, [org], /permission/i);
      },
    );
  });
});
