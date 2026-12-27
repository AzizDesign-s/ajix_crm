import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_fiscal_target_qa" && !url.search;
afterAll(closePool);
type Period = {
  kind: "quarter" | "year";
  period_start: string;
  period_end: string;
  fiscal_start_month: number;
  quarter_no: number | null;
  currency: string;
  timezone: string;
  target: string | null;
};
describe.skipIf(!enabled)("independent fiscal sales targets", () => {
  it("uses actual fiscal calendar, exact wins, independent targets, stale/CAS and current permission gates", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    let qStart: string,
      qEnd: string,
      yStart: string,
      yEnd: string,
      startMonth: number,
      role: string,
      monthlyCount: number;
    await withSetup(
      async (db) => {
        role = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            manager,
          ])
        ).rows[0].role_id;
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,k,'all'::public.record_scope from unnest(array['reports.read','deals.read']) k on conflict(role_id,permission_key) do update set scope='all'",
          [org, role],
        );
        await db.query("update organizations set currency='KWD',timezone='Asia/Dubai' where id=$1", [org]);
        await db.query(
          "update organization_settings set fiscal_year_start_month=mod(extract(month from (statement_timestamp() at time zone 'Asia/Dubai')::date)::int-1+5,12)+1 where organization_id=$1",
          [org],
        );
        await db.query(
          "update deals set deleted_at=now() where organization_id=$1 and currency='KWD' and deleted_at is null",
          [org],
        );
        const periods = (
          await db.query(
            "select k.kind,p.period_start::text,p.period_end::text,p.fiscal_start_month,p.quarter_no from (values('quarter'),('year')) k(kind) cross join lateral private.workspace_fiscal_sales_target_period($1,k.kind) p",
            [org],
          )
        ).rows;
        const q = periods.find((r) => r.kind === "quarter"),
          y = periods.find((r) => r.kind === "year");
        qStart = q.period_start;
        qEnd = q.period_end;
        yStart = y.period_start;
        yEnd = y.period_end;
        startMonth = q.fiscal_start_month;
        expect(q.quarter_no).toBe(3);
        expect(y.quarter_no).toBeNull();
        expect(qStart > yStart).toBe(true);
        monthlyCount = (
          await db.query(
            "select count(*)::int n from private.workspace_monthly_sales_targets where organization_id=$1",
            [org],
          )
        ).rows[0].n;
        const stage = (
          await db.query("select id,pipeline_id from pipeline_stages where organization_id=$1 and kind='won' limit 1", [
            org,
          ])
        ).rows[0];
        for (const [name, value, who, currency, wonExpr, deleted] of [
          ["Quarter boundary", 150.25, owner, "KWD", "$2::date::timestamp at time zone 'Asia/Dubai'", false],
          ["Unassigned", 10, null, "KWD", "statement_timestamp()", false],
          [
            "Annual only",
            200,
            owner,
            "KWD",
            "($2::date::timestamp at time zone 'Asia/Dubai')-interval '1 second'",
            false,
          ],
          [
            "Before fiscal",
            999,
            owner,
            "KWD",
            "($3::date::timestamp at time zone 'Asia/Dubai')-interval '1 second'",
            false,
          ],
          ["Future", 999, owner, "KWD", "statement_timestamp()+interval '1 hour'", false],
          ["Foreign currency", 999, owner, "USD", "statement_timestamp()", false],
          ["Deleted", 999, owner, "KWD", "statement_timestamp()", true],
        ] as const) {
          const d = (
            await db.query(
              "insert into deals(organization_id,pipeline_id,stage_id,name,owner_id,currency,value,deleted_at) values($1,$2,$3,$4,$5,$6,$7,case when $8::boolean then now() end) returning id",
              [org, stage.pipeline_id, stage.id, "QA " + name + " " + randomUUID(), who, currency, value, deleted],
            )
          ).rows[0].id;
          await db.query("select private.allow_workflow('deal_stage')");
          // Keep every param typed when expression does not use the fiscal boundaries.
          await db.query(
            `update deals set won_at=(${wonExpr}) where id=$1 and $2::date is not null and $3::date is not null`,
            [d, qStart, yStart],
          );
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const rpc = "select public.workspace_fiscal_sales_targets($1) d";
        const write = "select public.set_workspace_fiscal_sales_target($1,$2,$3,$4,$5,$6,$7,$8,$9) d";
        const read = async () => (await db.query(rpc, [org])).rows[0].d;
        const period = (data: { periods: Period[] }, kind: Period["kind"]) =>
          data.periods.find((p) => p.kind === kind)!;
        const args = (p: Period, expected: string | null, target: string) => [
          org,
          p.kind,
          p.period_start,
          p.period_end,
          p.fiscal_start_month,
          p.currency,
          p.timezone,
          expected,
          target,
        ];
        const set = async (p: Period, expected: string | null, target: string) =>
          (await db.query(write, args(p, expected, target))).rows[0].d;
        let data = await read();
        expect(data.can_set).toBe(true);
        const q = period(data, "quarter"),
          y = period(data, "year");
        expect(q).toMatchObject({
          period_start: qStart,
          period_end: qEnd,
          fiscal_start_month: startMonth,
          quarter_no: 3,
          currency: "KWD",
          timezone: "Asia/Dubai",
          target: null,
          achieved: "160.25",
          remaining: null,
          percentage: null,
        });
        expect(y).toMatchObject({
          period_start: yStart,
          period_end: yEnd,
          quarter_no: null,
          target: null,
          achieved: "360.25",
          remaining: null,
          percentage: null,
        });
        await expectDbError(db, rpc, [foreign], /permission/i);
        await expectDbError(db, write, [foreign, ...args(q, null, "1000").slice(1)], /permission/i);
        await expectDbError(db, "select * from private.workspace_fiscal_sales_targets", [], /permission/i);
        await expectDbError(db, write, args(q, null, "0"), /positive/i);
        await expectDbError(db, write, args(q, null, "1.001"), /decimal/i);
        expect(await set({ ...q, timezone: "UTC" }, null, "1000")).toBe("stale");
        expect(await set(q, null, "1000.25")).toBe("saved");
        expect(await set(q, null, "1000.25")).toBe("conflict");
        expect(await set(q, "1000.25", "1000.25")).toBe("unchanged");
        expect(await set(y, null, "2200")).toBe("saved");
        data = await read();
        expect(period(data, "quarter")).toMatchObject({ target: "1000.25", remaining: "840.00", percentage: "16.0" });
        expect(period(data, "year")).toMatchObject({ target: "2200.00", remaining: "1839.75", percentage: "16.4" });
        expect(await set(q, "1000.25", "100.00")).toBe("saved");
        expect(period(await read(), "quarter")).toMatchObject({
          target: "100.00",
          remaining: "0",
          percentage: "160.3",
        });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
        ]);
        expect((await read()).can_set).toBe(false);
        await expectDbError(db, write, args(q, "100.00", "50"), /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
        ]);
        expect((await read()).can_set).toBe(false);
        await expectDbError(db, write, args(q, "100.00", "50"), /permission/i);
        for (const field of ["status", "won_at", "currency", "value"]) {
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal',$3,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role, field],
          );
          await db.query("set local role authenticated");
          await expectDbError(db, rpc, [org], /permission/i);
          await db.query("reset role");
          await db.query(
            "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field=$3",
            [org, role, field],
          );
          await db.query("set local role authenticated");
        }
        await db.query("reset role");
        await db.query(
          "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        await db.query(
          "update organization_settings set fiscal_year_start_month=mod(fiscal_year_start_month,12)+1 where organization_id=$1",
          [org],
        );
        await db.query("set local role authenticated");
        expect(period(await read(), "quarter").target).toBeNull();
        expect(period(await read(), "year").target).toBeNull();
        expect(await set(q, "100.00", "50")).toBe("stale");
        await db.query("reset role");
        await db.query("update organization_settings set fiscal_year_start_month=$2 where organization_id=$1", [
          org,
          startMonth,
        ]);
        await db.query("update organizations set timezone='UTC' where id=$1", [org]);
        await db.query("set local role authenticated");
        expect(period(await read(), "quarter").target).toBeNull();
        expect(await set(q, "100.00", "50")).toBe("stale");
        await db.query("reset role");
        await db.query("update organizations set timezone='Asia/Dubai' where id=$1", [org]);
        await db.query("set local role authenticated");
        expect(period(await read(), "quarter").target).toBe("100.00");
        expect(period(await read(), "year").target).toBe("2200.00");
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int n from private.workspace_monthly_sales_targets where organization_id=$1",
              [org],
            )
          ).rows[0].n,
        ).toBe(monthlyCount);
        const audits = (
          await db.query(
            "select changes from audit_logs where organization_id=$1 and action='fiscal_sales_target.configured'",
            [org],
          )
        ).rows;
        expect(audits).toHaveLength(3);
        expect(audits.every((a) => !Object.keys(a.changes).includes("target"))).toBe(true);
      },
    );
  });
});
