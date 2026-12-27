import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "organization monthly forecast and target",
  () => {
    it("uses real month/currency/expected dates and probability, and rejects hidden-field or narrower scopes", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        owner = await userId("owner@falcon.dev"),
        manager = await userId("manager@falcon.dev");
      let expected: number;
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              manager,
            ])
          ).rows[0].role_id;
          for (const key of ["reports.read", "deals.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'all') on conflict(role_id,permission_key) do update set scope='all'",
              [org, role, key],
            );
          await db.query("update organizations set currency='KWD' where id=$1", [org]);
          await db.query(
            "update deals set deleted_at=now() where organization_id=$1 and currency='KWD' and deleted_at is null",
            [org],
          );
          const p = (
            await db.query(
              "select month_start::text,currency,timezone,(statement_timestamp() at time zone timezone)::date::text today from private.workspace_sales_target_period($1)",
              [org],
            )
          ).rows[0];
          await db.query(
            "insert into private.workspace_monthly_sales_targets(organization_id,month_start,currency,target,configured_by) values($1,$2,$3,1000,$4) on conflict(organization_id,month_start,currency) do update set target=1000",
            [org, p.month_start, p.currency, owner],
          );
          const stages = (
            await db.query(
              "select o.id as opened,o.pipeline_id,o.probability,(select w.id from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won' limit 1) as won from pipeline_stages o where o.organization_id=$1 and o.kind='open' and exists(select 1 from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won') limit 1",
              [org],
            )
          ).rows[0];
          expected = 250.005 + stages.probability;
          const otherCurrency = p.currency === "USD" ? "AED" : "USD";
          for (const [name, stage, value, prob, curr, dateExpr, deleted] of [
            ["Book", stages.won, 150.25, null, p.currency, "$7::date", false],
            ["Future win", stages.won, 900, null, p.currency, "$7::date", false],
            ["Open explicit", stages.opened, 500.01, 50, p.currency, "$7::date", false],
            ["Open fallback", stages.opened, 100, null, p.currency, "$7::date", false],
            ["Open overdue", stages.opened, 900, 80, p.currency, "$7::date-1", false],
            [
              "Open next month",
              stages.opened,
              900,
              80,
              p.currency,
              "date_trunc('month',$7::date)+interval '1 month'",
              false,
            ],
            ["Open FX", stages.opened, 900, 80, otherCurrency, "$7::date", false],
            ["Closed FX", stages.won, 800, null, otherCurrency, "$7::date", false],
            ["Deleted open", stages.opened, 800, 100, p.currency, "$7::date", true],
          ] as const) {
            const inserted = await db.query(
              `insert into deals(organization_id,owner_id,pipeline_id,stage_id,name,currency,expected_close_date,value,probability,deleted_at)
         values($1,$2,$3,$4,$5,$6,${dateExpr},$8,$9,case when $10::boolean then now() else null end) returning id`,
              [
                org,
                owner,
                stages.pipeline_id,
                stage,
                `QA ${name} ${randomUUID().slice(0, 8)}`,
                curr,
                p.today,
                value,
                prob,
                deleted,
              ],
            );
            if (name === "Future win") {
              await db.query("select private.allow_workflow('deal_stage')");
              await db.query("update deals set won_at=now()+interval '1 hour' where id=$1", [inserted.rows[0].id]);
            }
          }
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const rpc = "select public.workspace_monthly_target_forecast($1) d";
          const read = async () => (await db.query(rpc, [org])).rows[0].d;
          const model = await read();
          expect(model).toMatchObject({
            currency: "KWD",
            target: "1000.00",
            booked: "150.25",
            weighted: expected.toFixed(3),
            open_count: 2,
            projected: (150.25 + expected).toFixed(3),
            variance: (150.25 + expected - 1000).toFixed(3),
          });
          await expectDbError(db, rpc, [foreign], /permission/i);
          await db.query("reset role");
          await db.query(
            "delete from private.workspace_monthly_sales_targets where organization_id=$1 and month_start=$2 and currency=$3",
            [org, model.month, model.currency],
          );
          await db.query("set local role authenticated");
          expect(await read()).toMatchObject({ target: null, variance: null, weighted: expected.toFixed(3) });
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','expected_close_date','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role],
          );
          await db.query("set local role authenticated");
          await expectDbError(db, rpc, [org], /permission/i);
          await db.query("reset role");
          await db.query(
            "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field='expected_close_date'",
            [org, role],
          );
          await db.query(
            "update role_permissions set scope='own' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          await expectDbError(db, rpc, [org], /permission/i);
        },
      );
    });
  },
);
