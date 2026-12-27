import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, TEST_DATABASE_URL } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("dashboard directory product smoke", () => {
  it("shows active directory totals and saves the new widget in the account layout", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const expected = (
        await db.query(
          "select (select count(*)::int from public.contacts where organization_id=$1 and deleted_at is null and archived_at is null) contacts,(select count(*)::int from public.companies where organization_id=$1 and deleted_at is null and archived_at is null) companies",
          [org],
        )
      ).rows[0];
      const actual = (await db.query("select public.workspace_dashboard_directory_counts($1) v", [org])).rows[0].v;
      expect(actual).toEqual(expected);
      const layout = { order: ["directory-metrics", "lead-metrics"], hidden: [], wide: [] };
      const saved = (
        await db.query("select public.workspace_dashboard_preference($1,'save',$2) v", [org, JSON.stringify(layout)])
      ).rows[0].v;
      expect(saved.order).toContain("directory-metrics");
      expect(
        (await db.query("select public.workspace_dashboard_preference($1,'read') v", [org])).rows[0].v.order,
      ).toContain("directory-metrics");
    });
  });
});
