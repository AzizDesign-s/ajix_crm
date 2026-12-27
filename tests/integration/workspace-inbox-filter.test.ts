import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const suite = TEST_DATABASE_URL ? describe : describe.skip;
const query = "select public.workspace_inbox_filter($1,$2) as hidden";
afterAll(closePool);

suite("workspace inbox display preferences", () => {
  it("persists approved optional filters, never a billing filter, and isolates workspace members", async () => {
    const [falcon, oasis, colleague] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("sara@falcon.dev"),
    ]);
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const original = (await db.query(query, [falcon, null])).rows[0].hidden;
      expect(original).toEqual([]);
      expect((await db.query(query, [falcon, ["lead.captured", "task.overdue"]])).rows[0].hidden).toEqual([
        "lead.captured",
        "task.overdue",
      ]);
      await expectDbError(db, query, [falcon, ["subscription.renewal_reminder"]], /invalid inbox filter/i);
      await expectDbError(db, query, [oasis, ["task.overdue"]], /permission|forbid/i);
      await expectDbError(db, query, [oasis, null], /permission|forbid/i);
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: colleague, role: "authenticated", aal: "aal1" }),
      ]);
      expect((await db.query(query, [falcon, null])).rows[0].hidden).toEqual([]);
    });
  });
});
