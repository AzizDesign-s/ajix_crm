import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_forecast_field_scope_qa" ||
    Boolean(target.search),
)("forecast field and row scope", () => {
  for (const [field, access] of [
    ["expected_close_date", "hidden"],
    ["status", "hidden"],
    ["currency", "hidden"],
    ["value", "hidden"],
    ["probability", "hidden"],
    ["expected_close_date", "read"],
    ["status", "read"],
    ["currency", "read"],
  ] as const) {
    it(`uses actual saved ${field}:${access} without exposing peer reporting values`, async () => {
      const [org, foreign, actor, owner] = await Promise.all([
        orgId("falcon-interiors"),
        orgId("oasis-realty"),
        userId("sara@falcon.dev"),
        userId("owner@falcon.dev"),
      ]);
      let day = "",
        deal = "";
      await withSetup(
        async (db) => {
          await db.query("update public.automation_workflows set is_active=false");
          const ctx = (
            await db.query(
              "select currency,(statement_timestamp() at time zone timezone)::date::text as day from public.organizations where id=$1",
              [org],
            )
          ).rows[0];
          day = ctx.day;
          const stage = (
            await db.query(
              "select id,pipeline_id from public.pipeline_stages where organization_id=$1 and kind='open' limit 1",
              [org],
            )
          ).rows[0];
          const role = (
            await db.query(
              "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
              [org, actor],
            )
          ).rows[0].role_id;
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'reports.read','own'),($1,$2,'deals.read','all') on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role],
          );
          const insert =
            "insert into public.deals(organization_id,owner_id,name,pipeline_id,stage_id,status,currency,value,probability,expected_close_date) values($1,$2,$3,$4,$5,'open',$6,$7,50,$8::date) returning id";
          for (const [member, label, amount] of [
            [actor, "Synthetic own future forecast", 12345.67],
            [owner, "Synthetic peer future forecast", 54321.09],
          ] as const)
            await db.query(insert, [
              org,
              member,
              label,
              stage.pipeline_id,
              stage.id,
              "XTS",
              amount,
              new Date(Date.parse(day + "T00:00:00Z") + 45 * 86400000).toISOString().slice(0, 10),
            ]);
          deal = (
            await db.query(insert, [
              org,
              actor,
              "Synthetic own forecast month",
              stage.pipeline_id,
              stage.id,
              ctx.currency,
              777777.77,
              "2032-01-17",
            ])
          ).rows[0].id;
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
          ]);
          await db.query("select public.save_field_permissions($1,$2,$3)", [
            org,
            role,
            JSON.stringify([{ entity: "deal", field, access }]),
          ]);
          await db.query("reset role");
          await db.query("select set_config('request.jwt.claims','{}',true)");
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const classic =
            "select public.crm_report($1,'forecast',now()-interval '1 day',now()+interval '1 day','{}') data";
          const currency = "select public.workspace_currency_forecast($1,$2::date,$3) data";
          const raw = await db.query("select id from public.deals where organization_id=$1 and id=$2", [org, deal]);
          if (access === "hidden") {
            expect(raw.rows).toEqual([]);
            await expectDbError(db, classic, [org], /forecast|permission/i);
            await expectDbError(db, currency, [org, day, 30], /forecast|permission/i);
            await expectDbError(db, currency, [org, day, 60], /forecast|permission/i);
          } else {
            expect(raw.rows).toEqual([{ id: deal }]);
            const month = (await db.query(classic, [org])).rows[0].data.rows;
            expect(month).toContainEqual(expect.objectContaining({ label: "2032-01", value: 777777.77, count: 1 }));
            const horizon = async (days: number) =>
              (await db.query(currency, [org, day, days])).rows[0].data as { currency: string }[];
            expect((await horizon(30)).filter((r) => r.currency === "XTS")).toEqual([]);
            expect((await horizon(60)).filter((r) => r.currency === "XTS")).toEqual([
              { currency: "XTS", bucket: "period", count: 1, pipeline_value: 12345.67, weighted_value: 6172.84 },
            ]);
          }
          expect(
            (
              await db.query(
                "select public.crm_report($1,'activities',now()-interval '1 day',now()+interval '1 day','{}') data",
                [org],
              )
            ).rows[0].data,
          ).toMatchObject({ report: "activities" });
          await expectDbError(db, currency, [foreign, day, 60], /permission|forecast/i);
          await expectDbError(db, classic, [foreign], /permission|forecast|access/i);
        },
      );
    });
  }
});
