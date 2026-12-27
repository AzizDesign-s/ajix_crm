import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_QUOTE_COPY === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_quote_copy_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace quotation draft copy", () => {
  it("copies decimal-safe lines to a clean new draft", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_settings set quotation_settings=quotation_settings||'{\"approval_required\":false}'::jsonb where organization_id=$1",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const source = (
          await db.query("select public.create_quotation($1,$2) id", [
            org,
            {
              title: "Synthetic draft copy",
              currency: "AED",
              issue_date: "2020-01-01",
              terms: "Do not copy terms",
              customer_notes: "Do not copy customer notes",
              internal_notes: "Do not copy internal notes",
              items: [
                {
                  name: "QA",
                  item_type: "custom",
                  quantity: "1.225",
                  unit: "unit",
                  unit_price: "10.25",
                  discount_percent: "7.25",
                  tax_rate: "5",
                  tax_category: "standard",
                },
              ],
            },
          ])
        ).rows[0].id;
        await db.query("select public.submit_quotation($1)", [source]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [source]);
        const load =
          "select q.id,q.quote_number,q.internal_status,q.customer_status,q.contact_id,q.company_id,q.deal_id,v.id version,v.issue_date::text,v.is_locked,v.customer_notes,v.internal_notes,v.terms,v.total from public.quotations q join public.quotation_versions v on v.id=q.current_version_id where q.id=$1";
        const orig = (await db.query(load, [source])).rows[0];
        const dup = "select public.workspace_duplicate_quotation_draft($1,$2,$3) id";
        await expectDbError(db, dup, [foreign, source, orig.version], /permission/i);
        await expectDbError(db, dup, [org, source, source], /changed/i);
        const target = (await db.query(dup, [org, source, orig.version])).rows[0].id;
        const copied = (await db.query(load, [target])).rows[0];
        expect(copied).toMatchObject({
          internal_status: "draft",
          customer_status: "not_sent",
          is_locked: false,
          total: orig.total,
          customer_notes: null,
          internal_notes: null,
          contact_id: null,
          company_id: null,
          deal_id: null,
        });
        for (const key of ["id", "quote_number", "version", "issue_date", "terms"])
          expect(copied[key]).not.toBe(orig[key]);
        expect(
          (await db.query("select event from public.quotation_responses where quotation_id=$1", [target])).rows,
        ).toEqual([]);
        expect(
          (await db.query("select decision from public.quotation_approvals where quotation_id=$1", [target])).rows,
        ).toEqual([]);
      },
    );
  });
});
