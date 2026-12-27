import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_business_profile_license_qa" &&
  !url.search;
afterAll(closePool);
const snapshot = "select read_workspace_business_profile_revision($1) as v";
const update = "select update_workspace_business_profile_revision($1,$2,$3) as v";
const legacy = "select save_workspace_business_profile($1,$2)";
describe.skipIf(!enabled)("private business profile license details", () => {
  it("validates exact dates, rejects stale edits, preserves independent values and keeps audit private", async () => {
    const org = await orgId("oasis-realty"),
      other = await orgId("falcon-interiors");
    const old = { legal_name: "Synthetic company", billing_address: "Synthetic billing address" };
    const license = { trade_license_authority: "Synthetic non-UAE registry", trade_license_expiry: "2028-02-29" };
    await withSetup(
      async (db) => {
        await db.query(
          "insert into private.workspace_business_profiles(organization_id,details) values($1,$2) on conflict(organization_id) do update set details=excluded.details,revision=0",
          [org, old],
        );
      },
      { email: "owner@oasis.dev", aal: "aal1" },
      async (db) => {
        expect((await db.query(snapshot, [org])).rows[0].v).toEqual({ details: old, revision: 0 });
        await expectDbError(db, snapshot, [other], /permission/i);
        await expectDbError(db, update, [other, license, 0], /permission/i);
        await expectDbError(
          db,
          "select details from private.workspace_business_profiles where organization_id=$1",
          [org],
          /permission/i,
        );
        for (const invalid of [
          "2030-02-29",
          "2030-04-31",
          "0000-12-12",
          "2027-6-01",
          "2027/06/01",
          "2027-06-01T12:00:00Z",
        ])
          await expectDbError(db, update, [org, { trade_license_expiry: invalid }, 0], /invalid/i);
        await expectDbError(db, update, [org, { trade_license_authority: 42 }, 0], /invalid/i);
        await expectDbError(db, update, [org, { trade_license_authority: "x".repeat(161) }, 0], /invalid/i);
        await expectDbError(db, update, [org, license, null], /revision/i);
        expect((await db.query(update, [org, license, 0])).rows[0].v).toBe(1);
        expect((await db.query(snapshot, [org])).rows[0].v).toEqual({ details: { ...old, ...license }, revision: 1 });
        await expectDbError(db, update, [org, { trade_license_authority: "Should not overwrite" }, 0], /changed/i);
        await expectDbError(db, legacy, [org, { trade_license_expiry: null }], /legacy/i);
        await db.query(legacy, [org, { legal_name: "Renamed fixture" }]);
        expect((await db.query(snapshot, [org])).rows[0].v).toEqual({
          details: { ...old, ...license, legal_name: "Renamed fixture" },
          revision: 2,
        });
        expect((await db.query("select read_workspace_business_profile($1) as v", [org])).rows[0].v).toEqual({
          legal_name: "Renamed fixture",
          billing_address: old.billing_address,
        });
        expect((await db.query(update, [org, { trade_license_expiry: null }, 2])).rows[0].v).toBe(3);
        expect((await db.query(snapshot, [org])).rows[0].v.details).toEqual({
          legal_name: "Renamed fixture",
          billing_address: old.billing_address,
          trade_license_authority: license.trade_license_authority,
        });
        await db.query("reset role");
        const audits = (
          await db.query(
            "select changes from audit_logs where organization_id=$1 and action='workspace.business_profile.updated'",
            [org],
          )
        ).rows;
        expect(audits).toContainEqual({ changes: { fields: ["trade_license_authority", "trade_license_expiry"] } });
        expect(JSON.stringify(audits)).not.toContain(license.trade_license_authority);
        expect(JSON.stringify(audits)).not.toContain(license.trade_license_expiry);
      },
    );
    await asUser({ email: "omar@oasis.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, snapshot, [org], /permission/i);
      await expectDbError(db, update, [org, license, 0], /permission/i);
    });
  });
});
