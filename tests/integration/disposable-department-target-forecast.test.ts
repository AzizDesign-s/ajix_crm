import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_department_forecast_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("department monthly forecast and target", () => {
  it("requires organization-wide permission, uses explicit current department and never infers team hierarchy", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const manager = await userId("manager@falcon.dev"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev");
    let dept: string, other: string, empty: string, role: string, expected: number;
    await withSetup(
      async (db) => {
        for (const kind of ["First", "Second", "Empty"]) {
          const inserted = (
            await db.query("insert into departments(organization_id,name) values($1,$2) returning id", [
              org,
              "QA forecast " + kind + " " + randomUUID(),
            ])
          ).rows[0].id;
          if (kind === "First") dept = inserted;
          else if (kind === "Second") other = inserted;
          else empty = inserted;
        }
        role = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            manager,
          ])
        ).rows[0].role_id;
        // Manager and Sara are on the same existing team, but explicitly differ by department after the later move.
        await db.query(
          "update organization_memberships set department_id=case when user_id=$2 or user_id=$3 then $5::uuid when user_id=$4 then $6::uuid end where organization_id=$1 and user_id in($2,$3,$4,$7)",
          [org, manager, sara, rahul, dept!, other!, owner],
        );
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,k,'all'::public.record_scope from unnest(array['reports.read','deals.read','team.manage']) k on conflict(role_id,permission_key) do update set scope='all'",
          [org, role],
        );
        await db.query("update organizations set currency='KWD',timezone='Asia/Dubai' where id=$1", [org]);
        await db.query(
          "update deals set deleted_at=now() where organization_id=$1 and currency='KWD' and deleted_at is null",
          [org],
        );
        const p = (
          await db.query(
            "select month_start::text,currency,(statement_timestamp() at time zone timezone)::date::text today from private.workspace_sales_target_period($1)",
            [org],
          )
        ).rows[0];
        await db.query(
          "insert into private.workspace_department_sales_targets(organization_id,department_id,month_start,currency,target,configured_by) values($1,$2,$5,'KWD',1000,$6),($1,$3,$5,'KWD',700,$6),($1,$4,$5,'KWD',300,$6)",
          [org, dept!, other!, empty!, p.month_start, owner],
        );
        const stages = (
          await db.query(
            "select o.id as opened,o.pipeline_id,o.probability,(select w.id from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won' limit 1) as won from pipeline_stages o where o.organization_id=$1 and o.kind='open' and exists(select 1 from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won') limit 1",
            [org],
          )
        ).rows[0];
        expected = 250.005 + stages.probability;
        for (const [name, assignee, stage, value, prob, currency, date, deleted] of [
          ["First booked", manager, stages.won, 150.25, null, "KWD", "$7::date", false],
          ["Peer booked", sara, stages.won, 20, null, "KWD", "$7::date", false],
          ["Own open", manager, stages.opened, 500.01, 50, "KWD", "$7::date", false],
          ["Peer fallback", sara, stages.opened, 100, null, "KWD", "$7::date", false],
          ["Second open", rahul, stages.opened, 500, 80, "KWD", "$7::date", false],
          ["Second won", rahul, stages.won, 125, null, "KWD", "$7::date", false],
          ["No department", owner, stages.opened, 999, 100, "KWD", "$7::date", false],
          ["Unowned", null, stages.opened, 999, 100, "KWD", "$7::date", false],
          ["Overdue", sara, stages.opened, 999, 100, "KWD", "$7::date-1", false],
          [
            "Next month",
            sara,
            stages.opened,
            999,
            100,
            "KWD",
            "date_trunc('month',$7::date)+interval '1 month'",
            false,
          ],
          ["Undated", sara, stages.opened, 999, 100, "KWD", "nullif($7::date,$7::date)", false],
          ["Other FX", sara, stages.opened, 999, 100, "USD", "$7::date", false],
          ["Deleted", sara, stages.opened, 999, 100, "KWD", "$7::date", true],
          ["Future won", sara, stages.won, 999, null, "KWD", "$7::date", false],
        ] as const) {
          const d = await db.query(
            `insert into deals(organization_id,owner_id,pipeline_id,stage_id,name,currency,expected_close_date,value,probability,deleted_at) values($1,$2,$3,$4,$5,$6,${date},$8,$9,case when $10::boolean then now() else null end) returning id`,
            [
              org,
              assignee,
              stages.pipeline_id,
              stage,
              "QA " + name + " " + randomUUID(),
              currency,
              p.today,
              value,
              prob,
              deleted,
            ],
          );
          if (name === "Future won") {
            await db.query("select private.allow_workflow('deal_stage')");
            await db.query("update deals set won_at=now()+interval '1 hour' where id=$1", [d.rows[0].id]);
          }
        }
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        const rpc = "select public.workspace_department_sales_targets($1) d";
        const set = "select public.set_workspace_department_sales_target($1,$2,$3,$4,$5) d";
        const read = async () => (await db.query(rpc, [org])).rows[0].d;
        const getRow = (result: { rows: Array<{ id: string }> }, id: string) => result.rows.find((r) => r.id === id);
        let result = await read();
        expect(result).toMatchObject({ currency: "KWD", timezone: "Asia/Dubai", can_set: false, more: false });
        expect(getRow(result, dept)).toMatchObject({
          target: "1000.00",
          won: "170.25",
          forecast: {
            target: "1000.00",
            booked: "170.25",
            weighted: expected.toFixed(3),
            open_count: 2,
            projected: (170.25 + expected).toFixed(3),
            variance: (170.25 + expected - 1000).toFixed(3),
          },
        });
        expect(getRow(result, other)).toMatchObject({
          target: "700.00",
          forecast: {
            booked: "125.00",
            weighted: "400.000",
            open_count: 1,
            projected: "525.000",
            variance: "-175.000",
          },
        });
        expect(getRow(result, empty)).toMatchObject({
          target: "300.00",
          won: "0",
          forecast: { booked: "0", weighted: "0", open_count: 0, projected: "0", variance: "-300.00" },
        });
        await expectDbError(db, rpc, [foreign], /permission/i);
        await expectDbError(db, "select * from private.workspace_department_sales_targets", [], /permission/i);
        await expectDbError(db, set, [org, dept, result.month, "KWD", "1300"], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','probability','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect(getRow(await read(), dept)).toMatchObject({ target: "1000.00", won: "170.25", forecast: null });
        await db.query("reset role");
        await db.query(
          "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field='probability'",
          [org, role],
        );
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','owner_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field='owner_id'",
          [org, role],
        );
        // A team scope for either permission is insufficient, even if the manager belongs to the department.
        await db.query(
          "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='reports.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        await db.query("reset role");
        await db.query(
          "update role_permissions set scope='all' where organization_id=$1 and role_id=$2 and permission_key='reports.read'",
          [org, role],
        );
        await db.query(
          "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        await db.query("reset role");
        await db.query(
          "update role_permissions set scope='own' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from private.workspace_department_sales_targets where organization_id=$1 and department_id=$2 and month_start=$3 and currency='KWD'",
          [org, dept, result.month],
        );
        const teamBefore = (
          await db.query("select team_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].team_id;
        await db.query("update organization_memberships set department_id=$1 where organization_id=$2 and user_id=$3", [
          other,
          org,
          sara,
        ]);
        expect(
          (
            await db.query("select team_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              sara,
            ])
          ).rows[0].team_id,
        ).toBe(teamBefore);
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        result = await read();
        expect(getRow(result, dept)).toMatchObject({
          target: null,
          forecast: { target: null, variance: null, booked: "150.25", weighted: "250.005", open_count: 1 },
        });
        expect(getRow(result, other)).toMatchObject({
          target: "700.00",
          forecast: { booked: "145.00", open_count: 2 },
        });
        expect((await db.query(set, [org, dept, result.month, "KWD", "900.25"])).rows[0].d).toBe("saved");
        expect(getRow(await read(), dept)).toMatchObject({ target: "900.25", forecast: { target: "900.25" } });
      },
    );
  });
});
