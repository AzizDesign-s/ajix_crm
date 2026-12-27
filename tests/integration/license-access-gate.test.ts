import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("unsupported customer license launch gate", () => {
  it("rejects non-Full seats and invites even in the trusted provisioning transaction", async () => {
    const org = await orgId("falcon-interiors");
    // Use a non-owner to exercise the license constraint independently of ownership protection.
    const member = await userId("manager@falcon.dev");
    await withSetup(
      async (db) => {
        for (const license of ["lite", "billing"]) {
          await expectDbError(
            db,
            "update public.organization_memberships set license_key=$1 where organization_id=$2 and user_id=$3",
            [license, org, member],
            /organization_memberships_supported_license/,
          );
          await expectDbError(
            db,
            "insert into public.invitations (kind, organization_id, email, role_id, status, token_hash, license_key) select 'organization', $1, 'license-gate@example.invalid', id, 'revoked', 'qa-license-gate-token', $2 from public.organization_roles where organization_id=$1 and key='org_admin'",
            [org, license],
            /invitations_supported_license/,
          );
        }
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const membership = await db.query(
          "select license_key from public.organization_memberships where organization_id=$1 and user_id=$2",
          [org, member],
        );
        expect(membership.rows).toEqual([{ license_key: "full" }]);
        expect(
          (await db.query("select id from public.leads where organization_id=$1 limit 1", [org])).rows,
        ).toHaveLength(1);
      },
    );
  });
  it("preserves Full access to its own tenant and no access to another", async () => {
    const own = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect((await db.query("select id from public.leads where organization_id=$1 limit 1", [own])).rows).toHaveLength(
        1,
      );
      expect(
        (await db.query("select id from public.leads where organization_id=$1 limit 1", [other])).rows,
      ).toHaveLength(0);
    });
  });
});
