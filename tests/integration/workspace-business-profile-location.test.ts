import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
const snapshot = "select read_workspace_business_profile_revision($1) as v";
const update = "select update_workspace_business_profile_revision($1,$2,$3) as v";
describe.skipIf(!enabled)("private workspace business profile locations", () => {
  it("persists optional location metadata independently of the address, with ordinary authorized access", async () => {
    const org = await orgId("oasis-realty");
    const initial = { legal_name: "Synthetic business", billing_address: "Synthetic billing address" };
    await withSetup(
      async (db) => {
        await db.query(
          "insert into private.workspace_business_profiles(organization_id,details) values($1,$2) on conflict(organization_id) do update set details=excluded.details,revision=0",
          [org, initial],
        );
      },
      { email: "owner@oasis.dev", aal: "aal1" },
      async (db) => {
        const location = { country: "United Arab Emirates", emirate_region: "Dubai" };
        expect((await db.query(update, [org, location, 0])).rows[0].v).toBe(1);
        expect((await db.query(snapshot, [org])).rows[0].v).toEqual({
          details: { ...initial, ...location },
          revision: 1,
        });
        expect((await db.query("select read_workspace_business_profile($1) as v", [org])).rows[0].v).toEqual(initial);
        await expectDbError(db, update, [org, { country: "x".repeat(101) }, 1], /invalid/i);
        await expectDbError(db, update, [org, { country: "India" }, 0], /changed/i);
        expect((await db.query(update, [org, { emirate_region: "" }, 1])).rows[0].v).toBe(2);
        expect((await db.query(snapshot, [org])).rows[0].v).toEqual({
          details: { ...initial, country: location.country },
          revision: 2,
        });
      },
    );
    await asUser({ email: "omar@oasis.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, snapshot, [org], /permission/i);
    });
  });
});
