import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { dashboardWidgetIds } from "@/features/crm/workspace-dashboard-view";
import { optionalPanelIds } from "@/features/dashboard/workspace-widget-layout";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const seller = { email: "sara@falcon.dev", aal: "aal1" as const };
const none = async () => {};
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const panel = "public.workspace_dashboard_performance_panel($1,$2,now()-interval '365 days',now(),$3)";
type Row = { name: string; count: number; value: number; converted: number };
const sum = (rows: Row[], key: "count" | "value" | "converted") => rows.reduce((all, row) => all + Number(row[key]), 0);
const department = "7b000000-0000-4000-8000-000000000015";

describe.skipIf(!TEST_DATABASE_URL)("build batch fifteen", () => {
  it("adds up to the same won deals however they are grouped", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query("insert into public.departments(id,organization_id,name) values($1,$2,'QA B15 dept')", [
          department,
          org,
        ]);
        await db.query(
          "update public.organization_memberships set department_id=$1 where organization_id=$2 and user_id=$3",
          [department, org, sara],
        );
      },
      owner,
      async (db) => {
        const won = (
          await db.query(
            `select count(*)::int n,coalesce(sum(d.value) filter(where d.currency=btrim(o.currency)),0)::float total,
               count(*) filter(where d.owner_id=$2)::int hers
             from public.deals d join public.organizations o on o.id=d.organization_id
             where d.organization_id=$1 and d.deleted_at is null and d.status='won' and d.won_at between now()-interval '365 days' and now()`,
            [org, sara],
          )
        ).rows[0];
        expect(won.n).toBeGreaterThan(0);
        for (const id of optionalPanelIds.filter((key) => key !== "campaign-performance")) {
          const rows = (await value(db, panel, [org, id, null])).rows as Row[];
          expect(sum(rows, "count"), id).toBe(won.n);
          expect(sum(rows, "value"), id).toBeCloseTo(won.total, 2);
        }
        const units = (await value(db, panel, [org, "department-performance", null])).rows as Row[];
        expect(units.find((row) => row.name === "QA B15 dept")?.count ?? 0).toBe(won.hers);
        const narrowed = (await value(db, panel, [org, "employee-performance", "department:" + department])).rows;
        expect(sum(narrowed, "count")).toBe(won.hers);
      },
    );
  });
  it("counts campaign leads and adds a long tail together", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          `with c as (insert into public.campaigns(organization_id,name,channel)
             select $1,'QA B15 '||lpad(n::text,3,'0'),(select channel from public.campaigns limit 1) from generate_series(1,60) n returning id)
           insert into public.leads(organization_id,first_name,last_name,campaign_id,status_id,owner_id)
             select $1,'QA','B15',c.id,(select id from public.lead_statuses where organization_id=$1 and is_active order by sort_order limit 1),$2 from c`,
          [org, sara],
        );
      },
      owner,
      async (db) => {
        const { rows } = await db.query(
          "select count(*)::int n,count(*) filter(where converted_at is not null)::int converted from public.leads where organization_id=$1 and campaign_id is not null and deleted_at is null and created_at between now()-interval '365 days' and now()",
          [org],
        );
        const shown = (await value(db, panel, [org, "campaign-performance", null])).rows as Row[];
        expect(shown).toHaveLength(50);
        expect(shown.at(-1)!.name).toBe("Other");
        expect(sum(shown, "count")).toBe(rows[0].n);
        expect(sum(shown, "converted")).toBe(rows[0].converted);
      },
    );
  });
  it("refuses other workspaces, unknown panels, bad filters, hidden fields and people who see only their own deals", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    await withSetup(none, owner, async (db) => {
      await expectDbError(db, `select ${panel}`, [other, "team-performance", null], /.+/);
      for (const bad of ["pipeline", "agenda", null])
        await expectDbError(db, `select ${panel}`, [org, bad, null], /.+/);
      await expectDbError(db, `select ${panel}`, [org, "team-performance", "team:x"], /Invalid panel filter/);
      await expectDbError(
        db,
        `select ${panel}`,
        [org, "team-performance", "department:00000000-0000-4000-8000-000000000001"],
        /Invalid panel filter/,
      );
      await expectDbError(
        db,
        "select public.workspace_dashboard_performance_panel($1,'team-performance',now()-interval '400 days',now())",
        [org],
        /Invalid dashboard period/,
      );
    });
    const role = "(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)";
    const sara = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          `update public.role_permissions set scope='own' where organization_id=$1 and permission_key='deals.read' and role_id=${role}`,
          [org, sara],
        );
      },
      seller,
      async (db) => {
        for (const id of ["employee-performance", "team-performance", "department-performance", "branch-performance"])
          await expectDbError(db, `select ${panel}`, [org, id, null], /.+/);
      },
    );
  });
  it("saves optional panels with a comparison and refuses unknown settings", async () => {
    const org = await orgId("falcon-interiors");
    const save = "public.workspace_dashboard_preference($1,'save',$2)";
    const layout = {
      order: [...dashboardWidgetIds, ...optionalPanelIds, "team-performance~2"],
      hidden: ["agenda"],
      options: { "team-performance": { compare: true, days: 30 }, "lead-sources": { compare: false } },
    };
    await withSetup(none, owner, async (db) => {
      await value(db, save, [org, layout]);
      expect(await value(db, "public.workspace_dashboard_preference($1,'read')", [org])).toEqual(layout);
      for (const compare of ["true", 1, null])
        await expectDbError(
          db,
          `select ${save}`,
          [org, { ...layout, options: { "team-performance": { compare } } }],
          /Invalid dashboard/,
        );
    });
  });
});
