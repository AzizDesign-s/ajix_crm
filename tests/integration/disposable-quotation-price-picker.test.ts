import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_PRICE_PICKER === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_quote_price_picker_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("quotation price list lookup", () => {
  it("returns exact active matching prices for authorized drafts without editing any quote or base price", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    let product: string;
    await withSetup(
      async (db) => {
        const res = await db.query(
          "insert into public.products(organization_id,name,currency,unit_price) values($1,'QA quotation price product','AED',9.99) returning id",
          [org],
        );
        product = res.rows[0].id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const list = (
          await db.query(
            "select public.workspace_price_list_edit($1,null,'create','QA draft pricing','AED',null,null,false) id",
            [org],
          )
        ).rows[0].id;
        await db.query("select public.workspace_price_list_edit($1,$2,'entry',null,null,$3,'11.25',false)", [
          org,
          list,
          product,
        ]);
        const lookup = "select * from public.workspace_quotation_list_prices($1,$2,$3,$4)";
        const quote = (
          await db.query("select public.create_quotation($1,$2) id", [
            org,
            {
              title: "Disposable draft price selection",
              currency: "AED",
              items: [
                {
                  product_id: product,
                  item_type: "product",
                  name: "QA line",
                  quantity: "1",
                  unit: "unit",
                  unit_price: "9.99",
                  discount_percent: "0",
                  tax_rate: "0",
                  tax_category: "standard",
                },
              ],
            },
          ])
        ).rows[0].id;
        expect((await db.query(lookup, [org, quote, product, "AED"])).rows[0]?.amount).toBe("11.25");
        expect(
          (
            await db.query(
              "select i.unit_price from public.quotations q join public.quotation_items i on i.version_id=q.current_version_id where q.id=$1",
              [quote],
            )
          ).rows[0]?.unit_price,
        ).toBe("9.99");
        expect((await db.query(lookup, [org, null, product, "AED"])).rows).toEqual([
          { list_id: list, list_name: "QA draft pricing", amount: "11.25" },
        ]);
        expect((await db.query(lookup, [org, null, product, "USD"])).rows).toEqual([]);
        expect(
          (await db.query("select unit_price from public.products where id=$1", [product])).rows[0]?.unit_price,
        ).toBe("9.99");
        await expectDbError(db, lookup, [other, null, product, "AED"], /permission/i);
        await expectDbError(db, lookup, [org, product, product, "AED"], /permission/i);
        await db.query("select public.workspace_price_list_edit($1,$2,'archive',null,null,null,null,true)", [
          org,
          list,
        ]);
        expect((await db.query(lookup, [org, null, product, "AED"])).rows).toEqual([]);
      },
    );
  });
});
