import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_workspace_config_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("workspace configuration with explicit Data API privileges", () => {
  it("edits only allowed settings and makes package-free pipeline administration atomic", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_settings set tax_settings=tax_settings||jsonb_build_object('unlisted_fixture',true) where organization_id=$1",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const select = "select public.workspace_read_configuration($1) as config";
        const config = (await db.query(select, [org])).rows[0].config;
        expect(config.tax_settings).not.toHaveProperty("unlisted_fixture");
        const write =
          "select public.workspace_save_configuration($1,4,'yyyy-MM-dd',true,7,'Test VAT',true,31,'TEST','Fixture','09:15',$2)";
        await expectDbError(db, write, [org, "25:01"], /invalid/i);
        await db.query(write, [org, "18:00"]);
        expect((await db.query(select, [org])).rows[0].config).toMatchObject({
          fiscal_year_start_month: 4,
          tax_settings: { default_rate: 7 },
        });
        await expectDbError(
          db,
          "select notification_settings from public.organization_settings where organization_id=$1",
          [org],
          /permission/i,
        );
        await expectDbError(db, select, [other], /permission/i);
        await expectDbError(db, write, [other, "18:00"], /permission/i);
        expect((await db.query("select name from public.organizations where id=$1", [other])).rows).toEqual([]);
        const source = (
          await db.query(
            "insert into public.lead_sources(organization_id,key,name,sort_order) values($1,'qa_disposable','Fixture',50) returning id",
            [org],
          )
        ).rows[0].id;
        expect(
          (await db.query("update public.lead_sources set is_active=false where id=$1 returning is_active", [source]))
            .rows,
        ).toEqual([{ is_active: false }]);
        await expectDbError(
          db,
          "update public.lead_statuses set is_active=false where organization_id=$1 and is_system",
          [org],
          /cannot be disabled/i,
        );
        await expectDbError(db, "delete from public.pipeline_stages where organization_id=$1", [org], /permission/i);
        const pipeline = (await db.query("select public.workspace_create_pipeline($1,'Fixture Pipeline') as id", [org]))
          .rows[0].id;
        await db.query("select public.workspace_set_default_pipeline($1,$2)", [org, pipeline]);
        const stages = (await db.query("select id,kind from public.pipeline_stages where pipeline_id=$1", [pipeline]))
          .rows;
        expect(stages.map((s) => s.kind).sort()).toEqual(["lost", "open", "won"]);
        await expectDbError(
          db,
          "select public.workspace_set_default_pipeline($1,gen_random_uuid())",
          [org],
          /permission/i,
        );
        expect((await db.query("select is_default from public.pipelines where id=$1", [pipeline])).rows).toEqual([
          { is_default: true },
        ]);
        await expectDbError(
          db,
          "select public.workspace_delete_pipeline_stage($1,$2)",
          [org, stages.find((s) => s.kind === "won").id],
          /permission/i,
        );
        await db.query("select public.workspace_delete_pipeline_stage($1,$2)", [
          org,
          stages.find((s) => s.kind === "open").id,
        ]);
        expect(
          (await db.query("select kind from public.pipeline_stages where pipeline_id=$1", [pipeline])).rows,
        ).toHaveLength(2);
      },
    );
    await withSetup(
      async () => {},
      { email: "sara@falcon.dev" },
      async (db) => {
        await expectDbError(db, "select public.workspace_read_configuration($1)", [org], /permission/i);
        await expectDbError(db, "select public.workspace_create_pipeline($1,'Denied')", [org], /permission/i);
        await expectDbError(
          db,
          "insert into public.lead_sources(organization_id,key,name,sort_order) values($1,'qa_denied','Denied',50)",
          [org],
          /row-level security/i,
        );
      },
    );
  });
});
