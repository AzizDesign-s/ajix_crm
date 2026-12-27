import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  process.env.AJIX_DISPOSABLE_RESTRICTED_REVIEW === "1" &&
  target &&
  target.hostname === "127.0.0.1" &&
  target.pathname === "/ajix_restricted_review_ui_qa" &&
  !target.search,
);
afterAll(closePool);
describe.skipIf(!enabled)("restricted capacity runtime read", () => {
  it("reports the real default-off switch and rejects tenant or low assurance actors", async () => {
    const org = await orgId("falcon-interiors");
    const sub = (
      await getPool().query(
        "select id from public.subscriptions where organization_id=$1 and status in ('active','trialing','grace','suspended') limit 1",
        [org],
      )
    ).rows[0]?.id;
    expect(sub).toBeTruthy();
    const sql = "select public.read_restricted_capacity_review_status($1,$2) result";
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      const snapshot = (await db.query(sql, [org, sub])).rows[0]?.result;
      expect(snapshot.runtime_enabled).toBe(false);
      expect(snapshot.capacity.contract.organization_id).toBe(org);
    });
    await asUser({ email: "admin@ajix.dev", aal: "aal1" }, (db) => expectDbError(db, sql, [org, sub], /permission/i));
    await asUser({ email: "sara@falcon.dev", aal: "aal2" }, (db) => expectDbError(db, sql, [org, sub], /permission/i));
  });
});
