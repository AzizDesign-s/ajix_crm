import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_QUOTE_TERMS === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_quote_terms_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace quotation terms templates", () => {
  it("writes bounded bilingual own templates without exposing legacy notes/items", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.quotation_templates(organization_id,name,customer_notes,items) values($1,'Legacy hidden','Private old content','[{\"price\":12}]'::jsonb)",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const get = "select * from public.workspace_quote_terms_templates($1)";
        const write = "select public.workspace_write_quote_terms_template($1,$2,$3,$4,$5,$6,$7)";
        expect((await db.query(get, [org])).rows).toEqual([]);
        await expectDbError(db, write, [org, null, "save", "Invalid", "غير صالح", "Text", 0], /invalid/i);
        await expectDbError(db, write, [foreign, null, "save", "Other", "آخر", "Text", 14], /permission/i);
        await db.query(write, [org, null, "save", "Standard terms", "الشروط القياسية", "Plain terms", 14]);
        const saved = (await db.query(get, [org])).rows[0];
        expect(saved).toEqual({
          id: expect.any(String),
          name: "Standard terms",
          name_ar: "الشروط القياسية",
          terms: "Plain terms",
          validity_days: 14,
        });
        await expectDbError(db, get, [foreign], /permission/i);
        await expectDbError(db, "select customer_notes, items from public.quotation_templates", [], /permission/i);
        await db.query(write, [org, saved.id, "save", "Updated terms", "الشروط الجديدة", "More terms", 30]);
        expect((await db.query(get, [org])).rows[0]).toMatchObject({ name: "Updated terms", validity_days: 30 });
        await db.query(write, [org, saved.id, "delete", null, null, null, null]);
        expect((await db.query(get, [org])).rows).toEqual([]);
      },
    );
  });
});
