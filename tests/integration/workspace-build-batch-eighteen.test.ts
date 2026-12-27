import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const value = async (db: PoolClient, sql: string, p: unknown[] = []) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const become = (db: PoolClient, sub: string, aal = "aal2") =>
  db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub, role: "authenticated", aal })]);
type Row = { label: string | null; leads: number; won: number; won_value: string; converted: number };

describe.skipIf(!TEST_DATABASE_URL)("build batch eighteen", () => {
  it("lists employee sign-ins without shared accounts, older sign-ins or addresses", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, rahul] = [await userId("sara@falcon.dev"), await userId("rahul@falcon.dev")];
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_memberships set joined_at=now()-interval '10 days' where organization_id=$1 and user_id=any($2)",
          [org, [sara, rahul]],
        );
        // Rahul also belongs to another workspace, so none of that account's sign-ins may be listed.
        await db.query(
          "insert into public.organization_memberships(organization_id,user_id,role_id,status,joined_at) select $1,$2,id,'active',now() from public.organization_roles where organization_id=$1 and not is_superuser limit 1",
          [other, rahul],
        );
        for (const [who, device, days] of [
          [sara, "QA B18 new", 1],
          [sara, "QA B18 before joining", 20],
          [rahul, "QA B18 shared", 1],
        ])
          await db.query(
            "insert into private.account_sign_ins(session_id,user_id,device,ip,signed_in_at) values(gen_random_uuid(),$1,$2,'192.0.2.9',now()-make_interval(days=>$3))",
            [who, device, days],
          );
      },
      owner,
      async (db) => {
        const read = "public.workspace_employee_sign_ins($1,$2)";
        const seen = await value(db, read, [org, sara]);
        const devices = seen.rows.map((row: { device: string }) => row.device);
        expect(devices).toContain("QA B18 new");
        expect(devices).not.toContain("QA B18 before joining");
        expect(JSON.stringify(seen)).not.toContain("192.0.2.9");
        expect(await value(db, read, [org, rahul])).toEqual({ total: 0, shared: 1, rows: [] });
        await expectDbError(db, `select ${read}`, [other, null], /permission/i);
        await become(db, sara);
        await expectDbError(db, `select ${read}`, [org, null], /permission/i);
      },
    );
  });

  it("reports marketing results within the person's own records", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, rahul] = [await userId("sara@falcon.dev"), await userId("rahul@falcon.dev")];
    const read = "public.workspace_marketing_report($1,$2,current_date-1,current_date+1)";
    const label = "QA B18 campaign";
    await withSetup(
      async (db) => {
        const campaign = (
          await db.query(
            "insert into public.campaigns(organization_id,name,channel) values($1,$2,'event') returning id",
            [org, label],
          )
        ).rows[0].id;
        const currency = (await db.query("select currency from public.organizations where id=$1", [org])).rows[0]
          .currency;
        const leads: string[] = [];
        for (const who of [sara, rahul])
          leads.push(
            (
              await db.query(
                "insert into public.leads(organization_id,first_name,status_id,campaign_id,owner_id,utm) select $1,'QA B18',id,$2,$3,'{\"utm_source\":\"Facebook\"}' from public.lead_statuses where organization_id=$1 and is_default limit 1 returning id",
                [org, campaign, who],
              )
            ).rows[0].id,
          );
        for (const [money, amount] of [
          [currency, "120.50"],
          [currency === "USD" ? "AED" : "USD", "999"],
        ])
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id,lead_id) select $1,pipeline_id,id,'QA B18 won',$2,$3,$4,$5 from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
            [org, money, amount, rahul, leads[1]],
          );
      },
      owner,
      async (db) => {
        const find = (data: { rows: Row[] }, name: string) => data.rows.find((row) => row.label === name);
        const report = await value(db, read, [org, "campaign"]);
        // Two won deals, but only the amount in the workspace currency is added up.
        expect(find(report, label)).toMatchObject({ leads: 2, won: 2 });
        expect(Number(find(report, label)!.won_value)).toBe(120.5);
        expect(report.other_currency).toBeGreaterThanOrEqual(1);
        expect(find(await value(db, read, [org, "channel"]), "event")!.leads).toBeGreaterThanOrEqual(2);
        expect(find(await value(db, read, [org, "utm"]), "facebook")!.leads).toBeGreaterThanOrEqual(2);
        await expectDbError(db, `select ${read}`, [org, "owner"], /Invalid marketing report/);
        await expectDbError(
          db,
          "select public.workspace_marketing_report($1,'source',current_date-400,current_date)",
          [org],
          /Invalid marketing report/,
        );
        await expectDbError(db, `select ${read}`, [other, "campaign"], /permission/i);
        await become(db, sara);
        await expectDbError(db, `select ${read}`, [org, "campaign"], /permission/i);
        // With marketing access as well, but only their own records: one lead, and no deal of a colleague.
        await db.query("reset role");
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'marketing.read','own' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope='own'",
          [org, sara],
        );
        await db.query("set local role authenticated");
        expect(find(await value(db, read, [org, "campaign"]), label)).toMatchObject({ leads: 1, won: 0 });
      },
    );
  });

  it("previews and saves the new report groups with matching measures only", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const sara = await userId("sara@falcon.dev");
    const run = "public.preview_workspace_custom_report($1,$2,$3,current_date-300,current_date+1)";
    await withSetup(
      async () => {},
      owner,
      async (db) => {
        const totals: Record<string, number> = {};
        for (const [dataset, metrics] of [
          ["leads_source", ["count", "converted"]],
          ["leads_owner", ["count", "converted"]],
          ["deals_stage", ["count"]],
          ["deals_owner", ["count", "won"]],
          ["products_status", ["count"]],
        ] as const) {
          const result = await value(db, run, [org, dataset, metrics]);
          expect(result.truncated).toBe(false);
          for (const row of result.rows) expect(Object.keys(row.values).sort()).toEqual([...metrics].sort());
          totals[dataset] = result.rows.reduce(
            (sum: number, row: { values: { count: number } }) => sum + row.values.count,
            0,
          );
        }
        expect(totals.leads_source).toBe(totals.leads_owner);
        expect(totals.deals_stage).toBe(totals.deals_owner);
        expect(totals.leads_source).toBeGreaterThan(0);
        await expectDbError(db, `select ${run}`, [org, "deals_stage", ["won"]], /metrics/i);
        await expectDbError(db, `select ${run}`, [other, "leads_source", ["count"]], /permission/i);
        await become(db, sara);
        // A person limited to their own records never sees a colleague's group.
        const own = await value(db, run, [org, "leads_owner", ["count"]]);
        expect(own.rows.length).toBeLessThanOrEqual(1);
      },
    );
  });

  it("stores panel row limits and left-out cards but nothing else", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      owner,
      async (db) => {
        const save = "public.workspace_dashboard_preference($1,'save',$2)";
        const layout = (options: unknown) => JSON.stringify({ order: ["agenda", "lead-metrics"], hidden: [], options });
        const good = { agenda: { rows: 5, title: "Today" }, "lead-metrics": { skip: ["newLeads"] } };
        await db.query(`select ${save}`, [org, layout(good)]);
        expect((await value(db, "public.workspace_dashboard_preference($1,'read',null)", [org])).options).toEqual(good);
        for (const bad of [{ agenda: { rows: 7 } }, { agenda: { skip: ["a b"] } }, { agenda: { script: "x" } }])
          await expectDbError(db, `select ${save}`, [org, layout(bad)], /./);
      },
    );
  });
});
