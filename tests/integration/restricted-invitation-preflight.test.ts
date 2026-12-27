import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_restricted_invitation_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("restricted invitation preflight", () => {
  it("refuses foreign roles and non-reviewers, shows default-off and never reserves capacity", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const member = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    const findRole = async (user: string) =>
      (
        await getPool().query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
          org,
          user,
        ])
      ).rows[0].role_id;
    const role = await findRole(member),
      adminRole = await findRole(owner);
    const { id: sub } = (
      await getPool().query("select id from subscriptions where organization_id=$1 and status='active'", [org])
    ).rows[0];
    const sql = "select public.preview_restricted_invitation($1,$2,$3,$4,$5) as result";
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      const run = async (args: unknown[]) => (await db.query(sql, args)).rows[0].result;
      for (const license of ["lite", "billing"]) {
        expect(await run([org, sub, role, license, false])).toEqual({
          status: "launch_disabled",
          reservation_enabled: false,
        });
      }
      expect(await run([org, sub, adminRole, "lite", false])).toMatchObject({ status: "invalid_role" });
      expect(await run([other, sub, role, "billing", false])).toMatchObject({ status: "unavailable" });
      expect(await run([org, sub, role, "full", false])).toMatchObject({ status: "unsupported_class" });
      await db.query("reset role");
      await db.query("update private.restricted_license_runtime set enabled=true where singleton");
      await db.query("set local role authenticated");
      expect(await run([org, sub, role, "lite", false])).toMatchObject({
        status: "not_approved",
        reservation_enabled: false,
      });
    });
    for (const actor of [
      { email: "admin@ajix.dev", aal: "aal1" as const },
      { email: "owner@falcon.dev", aal: "aal2" as const },
    ]) {
      await asUser(actor, async (db) => expectDbError(db, sql, [org, sub, role, "billing", false], /permission/i));
    }
  });
});
