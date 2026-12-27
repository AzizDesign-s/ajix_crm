import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const suite = TEST_DATABASE_URL ? describe : describe.skip;
const call = "select public.workspace_table_preference($1,$2,$3,$4) as layout";
afterAll(closePool);

suite("personal workspace table preferences", () => {
  it("keeps preferences private and rejects other tenants, forged columns and filter data", async () => {
    const [falcon, oasis, colleague] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("sara@falcon.dev"),
    ]);
    const layout = { order: ["owner_name", "priority"], hidden: ["score"], density: "compact" };
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const owner = await userId("owner@falcon.dev");
      await db.query(call, [falcon, "leads", "save", JSON.stringify(layout)]);
      expect((await db.query(call, [falcon, "leads", "read", null])).rows[0].layout).toEqual(layout);

      for (const operation of ["read", "save", "clear"]) {
        await expectDbError(db, call, [oasis, "leads", operation, JSON.stringify(layout)], /forbid|permission/i);
      }
      await expectDbError(db, call, [falcon, "staff", "read", null], /forbid|permission/i);
      await expectDbError(
        db,
        call,
        [falcon, "leads", "save", JSON.stringify({ ...layout, order: ["tax_label"] })],
        /invalid table columns/i,
      );
      await expectDbError(
        db,
        call,
        [falcon, "leads", "save", JSON.stringify({ ...layout, filters: {} })],
        /invalid table layout/i,
      );
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: colleague, role: "authenticated", aal: "aal1" }),
      ]);
      expect((await db.query(call, [falcon, "leads", "read", null])).rows[0].layout).toBeNull();
      await db.query(call, [falcon, "leads", "clear", null]);
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
      ]);
      expect((await db.query(call, [falcon, "leads", "read", null])).rows[0].layout).toEqual(layout);
      await db.query(call, [falcon, "leads", "clear", null]);
      expect((await db.query(call, [falcon, "leads", "read", null])).rows[0].layout).toBeNull();
    });
  });
});
