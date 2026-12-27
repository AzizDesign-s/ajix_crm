import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("fictional directory status report product", () => {
  it("counts active and archived records for the selected creation date and saves both report definitions", async () => {
    const org = await orgId("falcon-interiors");
    const owner = await userId("owner@falcon.dev");
    const contactArchive = randomUUID();
    const companyArchive = randomUUID();
    const day = "2022-08-08";
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,created_at,deleted_at) values($1,$2,$3,'QA Contact Archive','2022-08-08T08:00:00Z',null),($4,$2,$3,'QA Contact Active','2022-08-08T23:59:59Z',null),($5,$2,$3,'QA Contact Later','2022-08-09T00:00:00Z',null),($6,$2,$3,'QA Contact Deleted','2022-08-08T08:00:00Z',now())",
          [contactArchive, org, owner, randomUUID(), randomUUID(), randomUUID()],
        );
        await db.query(
          "insert into public.companies(id,organization_id,owner_id,name,created_at,deleted_at) values($1,$2,$3,'QA Company Archive','2022-08-08T08:00:00Z',null),($4,$2,$3,'QA Company Active','2022-08-08T23:59:59Z',null),($5,$2,$3,'QA Company Later','2022-08-09T00:00:00Z',null),($6,$2,$3,'QA Company Deleted','2022-08-08T08:00:00Z',now())",
          [companyArchive, org, owner, randomUUID(), randomUUID(), randomUUID()],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const contact = (
          await db.query("select public.workspace_contact_archive_state($1,$2) v", [org, contactArchive])
        ).rows[0].v;
        const company = (
          await db.query("select public.workspace_company_archive_state($1,$2) v", [org, companyArchive])
        ).rows[0].v;
        await db.query("select public.set_workspace_contact_archive($1,$2,$3,true)", [
          org,
          contactArchive,
          contact.revision,
        ]);
        await db.query("select public.set_workspace_company_archive($1,$2,$3,true)", [
          org,
          companyArchive,
          company.revision,
        ]);
        for (const dataset of ["contacts_directory", "companies_directory"]) {
          const report = (
            await db.query("select public.preview_workspace_custom_report($1,$2,array['count'],$3,$3) v", [
              org,
              dataset,
              day,
            ])
          ).rows[0].v;
          expect(report).toEqual({
            truncated: false,
            rows: [
              { label: "active", values: { count: 1 } },
              { label: "archived", values: { count: 1 } },
            ],
          });
          const saved = (
            await db.query(
              "select public.change_workspace_builder_definition($1,'save',null,$2,$3,array['count'],$4,$4) v",
              [org, "QA " + dataset, dataset, day],
            )
          ).rows[0].v;
          expect(saved).toBe("saved");
        }
        const saved = (await db.query("select public.workspace_builder_definitions($1) v", [org])).rows[0].v;
        expect(saved.map((d: { dataset: string }) => d.dataset)).toEqual(
          expect.arrayContaining(["contacts_directory", "companies_directory"]),
        );
      },
    );
  });
});
