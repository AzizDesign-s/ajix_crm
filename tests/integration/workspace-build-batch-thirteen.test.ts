import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const none = async () => {};
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const panel = "public.workspace_dashboard_panel($1,$2,now()-interval '365 days',now(),$3)";
const recordLayout = "public.workspace_record_layout($1,$2,$3,$4,$5)";
const empty = { sections: [], hidden: [], required: [], limits: {}, rules: [] };
type Row = { name: string; count: number; value?: number; converted?: number };
const total = (data: { rows: Row[] }) => data.rows.reduce((sum, row) => sum + Number(row.count), 0);

describe.skipIf(!TEST_DATABASE_URL)("build batch thirteen", () => {
  it("matches the dashboard when nothing is narrowed", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      const page = await value(db, "public.crm_dashboard($1,now()-interval '365 days',now())", [org]);
      const pick = (rows: Row[], key: "count" | "value" | "converted") =>
        Object.fromEntries(rows.map((row) => [row.name, Number(row[key])]));
      const own = async (id: string) => (await value(db, panel, [org, id, null])).rows as Row[];
      const stages = await own("pipeline");
      expect(pick(stages, "count")).toEqual(pick(page.pipeline_by_stage, "count"));
      expect(pick(stages, "value")).toEqual(pick(page.pipeline_by_stage, "value"));
      expect(pick(await own("lead-status"), "count")).toEqual(pick(page.leads_by_status, "count"));
      const sources = await own("lead-sources");
      expect(pick(sources, "count")).toEqual(pick(page.lead_sources, "count"));
      expect(pick(sources, "converted")).toEqual(pick(page.lead_sources, "converted"));
      const months = page.won_trend.map((row: { month: string; count: number; value: number }) => ({
        ...row,
        name: row.month,
      }));
      expect(pick(await own("won-trend"), "value")).toEqual(pick(months, "value"));
      expect((await own("lead-conversion"))[0]).toMatchObject({
        count: page.leads.cohort_size,
        converted: page.leads.cohort_converted,
      });
    });
  });
  it("narrows to a person, team or department without adding records", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    const team = "7a000000-0000-4000-8000-000000000013";
    const department = "7b000000-0000-4000-8000-000000000013";
    await withSetup(
      async (db) => {
        await db.query("insert into public.departments(id,organization_id,name) values($1,$2,'QA B13 dept')", [
          department,
          org,
        ]);
        await db.query("insert into public.teams(id,organization_id,name) values($1,$2,'QA B13 team')", [team, org]);
      },
      owner,
      async (db) => {
        const every = total(await value(db, panel, [org, "lead-status", null]));
        const hers = total(await value(db, panel, [org, "lead-status", "owner:" + sara]));
        const expected = (
          await db.query(
            "select count(*)::int n from public.leads l join public.lead_statuses s on s.id=l.status_id and s.is_active where l.organization_id=$1 and l.owner_id=$2 and l.deleted_at is null and l.archived_at is null",
            [org, sara],
          )
        ).rows[0].n;
        expect(hers).toBe(expected);
        expect(hers).toBeLessThanOrEqual(every);
        // Nobody belongs to the new team or department yet, so both are empty instead of showing everything.
        expect(total(await value(db, panel, [org, "lead-status", "team:" + team]))).toBe(0);
        expect(total(await value(db, panel, [org, "lead-status", "department:" + department]))).toBe(0);
      },
    );
  });
  it("counts a team by its current members", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    const team = "7a000000-0000-4000-8000-000000000014";
    await withSetup(
      async (db) => {
        await db.query("insert into public.teams(id,organization_id,name) values($1,$2,'QA B13 team two')", [
          team,
          org,
        ]);
        await db.query(
          "update public.organization_memberships set team_id=$1 where organization_id=$2 and user_id=$3",
          [team, org, sara],
        );
      },
      owner,
      async (db) => {
        for (const id of ["lead-status", "pipeline"])
          expect((await value(db, panel, [org, id, "team:" + team])).rows).toEqual(
            (await value(db, panel, [org, id, "owner:" + sara])).rows,
          );
      },
    );
  });
  it("refuses unknown panels, broken filters, foreign workspaces and hidden owners", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const sara = await userId("sara@falcon.dev");
    const outsider = await userId("owner@oasis.dev");
    await withSetup(none, owner, async (db) => {
      for (const id of ["agenda", "Pipeline", null]) await expectDbError(db, `select ${panel}`, [org, id, null], /.+/);
      for (const who of ["owner:x", "branch:" + sara, "", "owner:" + outsider, "team:" + sara])
        await expectDbError(db, `select ${panel}`, [org, "pipeline", who], /Invalid panel filter/);
      await expectDbError(db, `select ${panel}`, [other, "pipeline", null], /.+/);
      await expectDbError(
        db,
        "select public.workspace_dashboard_panel($1,'pipeline',now()-interval '400 days',now())",
        [org],
        /period/,
      );
    });
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select $1,m.role_id,'deal','owner_id','hidden' from public.organization_memberships m where m.organization_id=$1 and m.user_id=$2 on conflict do nothing",
          [org, sara],
        );
      },
      { email: "sara@falcon.dev", aal: "aal1" },
      async (db) => {
        await expectDbError(db, `select ${panel}`, [org, "pipeline", "owner:" + sara], /.+/);
      },
    );
  });
  it("never shows a seller more than their own records", async () => {
    const org = await orgId("falcon-interiors");
    const boss = await userId("owner@falcon.dev");
    await withSetup(none, { email: "sara@falcon.dev", aal: "aal1" }, async (db) => {
      const readable = (await db.query("select id,owner_id from public.leads where organization_id=$1", [org])).rows;
      const shown = total(await value(db, panel, [org, "lead-status", "owner:" + boss]));
      expect(shown).toBeLessThanOrEqual(readable.filter((row) => row.owner_id === boss).length);
    });
  });
  it("saves the new panel settings and refuses broken ones", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      const save = "public.workspace_dashboard_preference($1,'save',$2)";
      const who = "owner:" + (await value(db, "auth.uid()::text", []));
      const make = (option: object) => ({ order: ["pipeline"], hidden: [], options: { pipeline: option } });
      const good = make({ chart: "bar", metric: "count", days: 30, who, target: 12.5, warn: 80 });
      await db.query(`select ${save}`, [org, good]);
      expect(await value(db, "public.workspace_dashboard_preference($1,'read')", [org])).toEqual(good);
      for (const option of [
        { days: 31 },
        { days: "30" },
        { metric: "sum" },
        { who: "owner:x" },
        { target: 0 },
        { target: "5" },
        { target: 1e13 },
        { warn: 50 },
        { target: 5, warn: 100 },
        { target: 5, warn: 1.5 },
        { secret: 1 },
      ])
        await expectDbError(db, `select ${save}`, [org, make(option)], /.+/);
    });
  });
  it("gives each role its own layout and falls back to the workspace one", async () => {
    const org = await orgId("falcon-interiors");
    const boss = await userId("owner@falcon.dev");
    const sara = await userId("sara@falcon.dev");
    await withSetup(none, owner, async (db) => {
      const role = (
        await db.query("select role_id from public.organization_memberships where organization_id=$1 and user_id=$2", [
          org,
          sara,
        ])
      ).rows[0].role_id;
      const everyone = { ...empty, required: ["industry"] };
      const sellers = {
        ...empty,
        sections: [{ title: "Key facts", titleAr: "أهم", fields: ["name", "custom_fields.code"] }],
        limits: { annual_revenue: { min: 1, max: 9 } },
        rules: [{ when: "size_range", is: ["1-10"], then: "require", field: "industry" }],
      };
      expect(await value(db, recordLayout, [org, "company", "read", null, null])).toBeNull();
      await db.query(`select ${recordLayout}`, [org, "company", "save", null, everyone]);
      await db.query(`select ${recordLayout}`, [org, "company", "save", role, sellers]);
      expect(await value(db, recordLayout, [org, "company", "read", null, null])).toEqual(everyone);
      const list = await value(db, recordLayout, [org, "company", "list", null, null]);
      expect(list.layouts).toHaveLength(2);
      expect(list.roles.length).toBeGreaterThan(1);
      const as = (id: string) =>
        db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: id, role: "authenticated", aal: "aal1" }),
        ]);
      await as(sara);
      expect(await value(db, recordLayout, [org, "company", "read", null, null])).toEqual(sellers);
      for (const operation of ["list", "save", "clear"])
        await expectDbError(db, `select ${recordLayout}`, [org, "company", operation, null, everyone], /.+/);
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: boss, role: "authenticated", aal: "aal2" }),
      ]);
      await db.query(`select ${recordLayout}`, [org, "company", "clear", role, null]);
      await as(sara);
      expect(await value(db, recordLayout, [org, "company", "read", null, null])).toEqual(everyone);
    });
  });
  it("refuses broken layouts, other workspaces' roles and direct table access", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    await withSetup(none, owner, async (db) => {
      const rule = { when: "size_range", is: [], then: "show", field: "industry" };
      const section = { title: "A", fields: ["name"] };
      for (const layout of [
        null,
        [],
        {},
        { ...empty, extra: 1 },
        { ...empty, hidden: "name" },
        { ...empty, hidden: ["Name;"] },
        { ...empty, hidden: ["name", "name"] },
        { ...empty, hidden: ["name"], required: ["name"] },
        { ...empty, sections: [{ title: " ", fields: [] }] },
        { ...empty, sections: [section, section] },
        { ...empty, sections: Array.from({ length: 13 }, () => ({ title: "A", fields: [] })) },
        { ...empty, limits: { name: { min: 5, max: 4 } } },
        { ...empty, limits: { name: {} } },
        { ...empty, limits: { name: { min: "5" } } },
        { ...empty, rules: [{ ...rule, then: "hide" }] },
        { ...empty, rules: [{ ...rule, field: "size_range" }] },
        { ...empty, rules: [{ ...rule, is: [1] }] },
        { ...empty, rules: Array.from({ length: 21 }, () => rule) },
      ])
        await expectDbError(
          db,
          `select ${recordLayout}`,
          [org, "company", "save", null, layout === null ? null : JSON.stringify(layout)],
          /Invalid record layout/,
        );
      await expectDbError(db, `select ${recordLayout}`, [org, "invoice", "read", null, null], /.+/);
      await expectDbError(db, `select ${recordLayout}`, [other, "company", "read", null, null], /.+/);
      await expectDbError(
        db,
        `select ${recordLayout}`,
        [org, "company", "save", "7c000000-0000-4000-8000-000000000013", empty],
        /.+/,
      );
      await expectDbError(db, "select * from private.workspace_record_layouts", [], /permission denied/i);
    });
  });
  it("records who changed a layout", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      await db.query(`select ${recordLayout}`, [org, "deal", "save", null, empty]);
      const { rows } = await db.query(
        "select action,changes from public.audit_logs where organization_id=$1 and action='record_layout.saved'",
        [org],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].changes).toMatchObject({ entity: "deal" });
    });
  });
});
