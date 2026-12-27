import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_APPROVAL_PAGING === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_approval_paging_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("paged workspace approval inbox", () => {
  it("shows older own requests without exposing comments or other tenants", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      reviewer = await userId("manager@falcon.dev");
    await withSetup(
      async (db) => {
        const quote = (
          await db.query(
            "insert into public.quotations(organization_id,quote_number,title,owner_id) values($1,'Q-PAGE-QA','Paging QA',$2) returning id",
            [org, owner],
          )
        ).rows[0].id;
        const version = (
          await db.query(
            "insert into public.quotation_versions(organization_id,quotation_id,version_no) values($1,$2,1) returning id",
            [org, quote],
          )
        ).rows[0].id;
        await db.query(
          `insert into public.quotation_approvals(organization_id,quotation_id,version_id,requested_by,decided_by,decision,requested_at,decided_at,comment)
       select $1,$2,$3,$4,$5,'approved','2099-01-01'::date + i,'2099-01-01'::date + i,'Internal QA note'
       from generate_series(1,51) i`,
          [org, quote, version, owner, reviewer],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const query = "select public.workspace_approval_inbox_page($1,$2,$3) result";
        const read = async (view: string, page: number) => (await db.query(query, [org, view, page])).rows[0].result;
        const first = await read("submitted", 1),
          next = await read("submitted", 2);
        expect(first.more).toBe(true);
        expect(first.rows).toHaveLength(50);
        expect(next.rows.filter((x: { quote_number: string }) => x.quote_number === "Q-PAGE-QA")).toHaveLength(1);
        expect(first.rows.some((r: { id: string }) => r.id === next.rows[0].id)).toBe(false);
        expect(next.rows[0]).not.toHaveProperty("comment");
        expect(
          (await read("decisions", 1)).rows.some((r: { quote_number: string }) => r.quote_number === "Q-PAGE-QA"),
        ).toBe(false);
        await expectDbError(db, query, [foreign, "submitted", 2], /permission/i);
        await expectDbError(db, query, [org, "submitted", 1001], /permission/i);
      },
    );
  });
});
