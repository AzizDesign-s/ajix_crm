import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  process.env.AJIX_DISPOSABLE_PRICE_LIST === "1" &&
  target &&
  target.hostname === "127.0.0.1" &&
  target.pathname === "/ajix_workspace_price_list_qa" &&
  !target.search,
);
afterAll(closePool);
describe.skipIf(!enabled)("workspace price book boundary", () => {
  it("stores a separate decimal price, archives safely and denies foreign records", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      employee = await userId("sara@falcon.dev");
    let item: string, foreign: string;
    await withSetup(
      async (db) => {
        const a = await db.query(
          "insert into public.products(organization_id,name,currency,unit_price) values($1,'QA price list item','AED',9.99) returning id",
          [org],
        );
        const b = await db.query(
          "insert into public.products(organization_id,name,currency,unit_price) values($1,'QA foreign price list item','AED',5.10) returning id",
          [other],
        );
        item = a.rows[0]!.id;
        foreign = b.rows[0]!.id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const found = await db.query(
          "select public.workspace_price_list_edit($1,null,'create','QA list','AED',null,null,false) id",
          [org],
        );
        const list = found.rows[0]!.id;
        const write = "select public.workspace_price_list_edit($1,$2,'entry',null,null,$3,$4,false)";
        await db.query(write, [org, list, item, "11.25"]);
        await expectDbError(db, write, [org, list, foreign, "11.25"], /permission/i);
        await expectDbError(db, write, [org, list, item, "11.251"], /invalid price/i);
        const get = "select public.workspace_price_list_read($1,$2) data";
        expect((await db.query(get, [org, list])).rows[0]?.data.entries[0]).toMatchObject({ price: "11.250" });
        expect((await db.query("select unit_price from public.products where id=$1", [item])).rows[0]?.unit_price).toBe(
          "9.99",
        );
        await expectDbError(db, "select price from private.workspace_price_list_entries", [], /permission/i);
        await expectDbError(db, get, [other, list], /permission/i);
        await db.query("select public.workspace_price_list_edit($1,$2,'archive',null,null,null,null,true)", [
          org,
          list,
        ]);
        await expectDbError(db, write, [org, list, item, "12.00"], /unavailable/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: employee, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, get, [org, list], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
        ]);
      },
    );
  });
});
