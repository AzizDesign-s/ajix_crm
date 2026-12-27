import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1240_qa" &&
  !url.search;

afterAll(closePool);
describe.skipIf(!enabled)("local fictional current batch product smoke", () => {
  it("loads and saves a file category and description, then reads the saved values", async () => {
    const org = await orgId("falcon-interiors");
    const owner = await userId("owner@falcon.dev");
    const attachment = randomUUID();
    await withSetup(
      async (db) => {
        const lead = (
          await db.query(
            "insert into public.leads(organization_id,owner_id,first_name,status_id) select $1,$2,'QA document lead',id from public.lead_statuses where organization_id=$1 and category='open' order by is_default desc,id limit 1 returning id",
            [org, owner],
          )
        ).rows[0]?.id;
        expect(lead).toBeTruthy();
        await db.query(
          "insert into public.attachments(id,organization_id,owner_id,storage_path,file_name,mime_type,size_bytes,lead_id) values($1,$2,$3,$4,'QA-reference.pdf','application/pdf',10,$5)",
          [attachment, org, owner, org + "/qa/" + attachment, lead],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = async () =>
          (await db.query("select public.workspace_attachment_metadata($1,$2) v", [org, attachment])).rows[0].v;
        expect(await read()).toMatchObject({
          category: "uncategorized",
          description: null,
          revision: 0,
          editable: true,
        });
        const saved = (
          await db.query("select public.save_workspace_attachment_metadata($1,$2,$3,$4,$5) v", [
            org,
            attachment,
            0,
            "reference",
            "Fictional reference document",
          ])
        ).rows[0].v;
        expect(saved).toMatchObject({
          category: "reference",
          description: "Fictional reference document",
          revision: 1,
        });
        expect(await read()).toEqual(saved);
      },
    );
  });
  it("runs the new quotation count report on the existing fictional records", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const expected = (
        await db.query(
          "select internal_status as label,count(*)::int as n from public.quotations where organization_id=$1 and deleted_at is null group by internal_status",
          [org],
        )
      ).rows;
      expect(expected.length).toBeGreaterThan(0);
      const actual = (
        await db.query(
          "select public.preview_workspace_custom_report($1,'quotation_approvals',array['count'],current_date-180,current_date+180) v",
          [org],
        )
      ).rows[0].v;
      expect(actual.truncated).toBe(false);
      expect(actual.rows).toHaveLength(expected.length);
      for (const row of expected) expect(actual.rows).toContainEqual({ label: row.label, values: { count: row.n } });
    });
  });
  it("creates a complete deal in a stage with the configured business fields", async () => {
    const org = await orgId("falcon-interiors");
    const owner = await userId("owner@falcon.dev");
    let pipeline = "",
      stage = "",
      contact = "",
      company = "";
    await withSetup(
      async (db) => {
        pipeline = (
          await db.query(
            "insert into public.pipelines(organization_id,name) values($1,'QA complete pipeline') returning id",
            [org],
          )
        ).rows[0].id;
        stage = (
          await db.query(
            "insert into public.pipeline_stages(organization_id,pipeline_id,name,kind,required_fields) values($1,$2,'QA Complete','open',array['value','expected_close_date','contact_id','company_id']) returning id",
            [org, pipeline],
          )
        ).rows[0].id;
        company = (
          await db.query(
            "insert into public.companies(organization_id,name,owner_id) values($1,'QA company',$2) returning id",
            [org, owner],
          )
        ).rows[0].id;
        contact = (
          await db.query(
            "insert into public.contacts(organization_id,first_name,owner_id,company_id) values($1,'QA contact',$2,$3) returning id",
            [org, owner, company],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const deal = (
          await db.query(
            "insert into public.deals(organization_id,pipeline_id,stage_id,name,owner_id,value,currency,expected_close_date,contact_id,company_id) values($1,$2,$3,'QA complete deal',$4,125,'AED',current_date+30,$5,$6) returning id,stage_id",
            [org, pipeline, stage, owner, contact, company],
          )
        ).rows[0];
        expect(deal.stage_id).toBe(stage);
      },
    );
  });
});
