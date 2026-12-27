import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const suite = TEST_DATABASE_URL ? describe : describe.skip;
const call = "select public.workspace_dashboard_preference($1,$2,$3) as layout";
afterAll(closePool);

suite("personal workspace dashboard preferences", () => {
  it("isolates saved layouts and rejects forged tenant, widget and payload keys", async () => {
    const [falcon, oasis, owner, colleague] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("sara@falcon.dev"),
    ]);
    const layout = { order: ["agenda", "deal-metrics"], hidden: ["lead-sources"] };
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      await db.query(call, [falcon, "save", JSON.stringify(layout)]);
      expect((await db.query(call, [falcon, "read", null])).rows[0].layout).toEqual(layout);
      const wideLayout = { ...layout, wide: ["agenda"] };
      await db.query(call, [falcon, "save", JSON.stringify(wideLayout)]);
      expect((await db.query(call, [falcon, "read", null])).rows[0].layout).toEqual(wideLayout);
      await expectDbError(
        db,
        call,
        [falcon, "save", JSON.stringify({ ...layout, wide: ["private"] })],
        /invalid dashboard widgets/i,
      );
      await expectDbError(
        db,
        call,
        [falcon, "save", JSON.stringify({ ...layout, wide: 42 })],
        /invalid dashboard layout/i,
      );
      await db.query(call, [falcon, "save", JSON.stringify(layout)]);
      for (const op of ["read", "save", "clear"])
        await expectDbError(db, call, [oasis, op, JSON.stringify(layout)], /forbid|permission/i);
      await expectDbError(
        db,
        call,
        [falcon, "save", JSON.stringify({ ...layout, order: ["private"] })],
        /invalid dashboard widgets/i,
      );
      await expectDbError(
        db,
        call,
        [falcon, "save", JSON.stringify({ ...layout, dateRange: "2025" })],
        /invalid dashboard layout/i,
      );
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: colleague, role: "authenticated", aal: "aal1" }),
      ]);
      expect((await db.query(call, [falcon, "read", null])).rows[0].layout).toBeNull();
      await db.query(call, [falcon, "clear", null]);
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
      ]);
      expect((await db.query(call, [falcon, "read", null])).rows[0].layout).toEqual(layout);
      await db.query(call, [falcon, "clear", null]);
      expect((await db.query(call, [falcon, "read", null])).rows[0].layout).toBeNull();
    });
  });
});
suite("subscription capacity dashboard layout", () => {
  it("keeps the capacity widget in the authorized owner's saved layout", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const layout = { order: ["subscription-capacity", "lead-metrics"], hidden: [], wide: ["subscription-capacity"] };
      await db.query(call, [org, "save", JSON.stringify(layout)]);
      expect((await db.query(call, [org, "read", null])).rows[0].layout).toEqual(layout);
    });
  });
});
