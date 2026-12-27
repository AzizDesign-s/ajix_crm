import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, TEST_DATABASE_URL } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1330_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("Deals shared layout product smoke", () => {
  it("saves and reads workspace and role layouts without modifying account preferences", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const layout = {
        order: ["stage_name", "expected_close_date", "owner_name"],
        hidden: ["owner_name"],
        density: "compact",
      };
      const account = async () =>
        (await db.query("select public.workspace_table_preference($1,'deals','read') v", [org])).rows[0].v;
      const before = await account();
      const beforeRole = (await db.query("select public.workspace_deal_role_table_default($1,'read') v", [org])).rows[0]
        .v;
      expect(beforeRole.roles.length).toBeGreaterThan(0);
      const role = beforeRole.roles[0].id;
      expect(
        (await db.query("select public.workspace_deal_table_default($1,'save',$2) v", [org, JSON.stringify(layout)]))
          .rows[0].v,
      ).toEqual(layout);
      expect((await db.query("select public.workspace_deal_table_default($1,'read') v", [org])).rows[0].v).toEqual(
        layout,
      );
      const saved = (
        await db.query("select public.workspace_deal_role_table_default($1,'save',$2,$3) v", [
          org,
          role,
          JSON.stringify(layout),
        ])
      ).rows[0].v;
      expect(saved.density).toBe("compact");
      expect(
        (await db.query("select public.workspace_deal_role_table_default($1,'read') v", [org])).rows[0].v.roles.find(
          (r: { id: string }) => r.id === role,
        ).hasDefault,
      ).toBe(true);
      await db.query("select public.workspace_deal_role_table_default($1,'clear',$2)", [org, role]);
      await db.query("select public.workspace_deal_table_default($1,'clear')", [org]);
      expect((await db.query("select public.workspace_deal_table_default($1,'read') v", [org])).rows[0].v).toBeNull();
      expect(await account()).toEqual(before);
    });
  });
});
