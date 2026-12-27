import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated product category lifecycle", () => {
  it("preserves historical associations, blocks live references and validates exact revision", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      other = await orgId("oasis-realty");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const insert = async (name: string) =>
          (
            await db.query("insert into product_categories(organization_id,name) values($1,$2) returning id", [
              org,
              name,
            ])
          ).rows[0].id;
        const category = await insert("QA rollback lifecycle"),
          duplicate = await insert("QA rollback duplicate");
        const state = async () =>
          (
            await db.query("select name,archived_at,updated_at::text stamp from product_categories where id=$1", [
              category,
            ])
          ).rows[0];
        const action = async (op: string, stamp: string, name: string | null = null) =>
          (
            await db.query("select public.workspace_product_category_lifecycle($1,$2,$3,$4,$5) result", [
              org,
              category,
              op,
              stamp,
              name,
            ])
          ).rows[0].result;
        const initial = await state();
        expect(await action("rename", initial.stamp, "QA rollback duplicate")).toEqual({ status: "duplicate" });
        expect(await action("rename", initial.stamp, "  QA renamed category  ")).toEqual({ status: "saved" });
        expect((await state()).name).toBe("QA renamed category");
        expect(await action("archive", initial.stamp)).toEqual({ status: "stale" });
        const product = (
          await db.query(
            "insert into products(organization_id,name,owner_id,category_id) values($1,'QA rollback product',$2,$3) returning id",
            [org, owner, category],
          )
        ).rows[0].id;
        expect(await action("archive", (await state()).stamp)).toEqual({ status: "in_use" });
        await db.query("update products set category_id=$2 where id=$1", [product, duplicate]);
        expect(await action("archive", (await state()).stamp)).toEqual({ status: "saved" });
        expect((await state()).archived_at).not.toBeNull();
        await expectDbError(
          db,
          "update products set category_id=$2 where id=$1",
          [product, category],
          /archived|unavailable|permission/i,
        );
        expect(await action("restore", (await state()).stamp)).toEqual({ status: "saved" });
        expect((await state()).archived_at).toBeNull();
        await db.query("update products set category_id=$2 where id=$1", [product, category]);
        await expectDbError(
          db,
          "select public.workspace_product_category_lifecycle($1,$2,'archive',$3,null)",
          [other, category, (await state()).stamp],
          /forbidden|permission/i,
        );
      },
    );
  });
});
