import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_restricted_launch_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("restricted license launch review remains non-activating", () => {
  it("requires current capacity, exact tenant/version, explicit opt-in and platform MFA", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const admin = await userId("admin@ajix.dev"),
      tenant = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev");
    let subscription = "",
      version = "";
    await withSetup(
      async (db) => {
        const {
          rows: [s],
        } = await db.query(
          "select id,package_version_id from subscriptions where organization_id=$1 and status in ('active','trialing','grace','suspended')",
          [org],
        );
        subscription = s.id;
        version = s.package_version_id;
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity,monthly_price_minor) values($1,'lite',10,1500),($1,'billing',1,0) on conflict(package_version_id,license_key) do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const get = "select public.read_restricted_license_launch_review($1,$2) v";
        const mark = "select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,$6,$7,$8) v";
        const prep = "select public.prepare_restricted_license_capacity($1,$2,$3,$4,$5,true) v";
        const commercial = "select public.review_restricted_license_capacity($1,$2) v";
        const approve = "select public.approve_restricted_license_capacity($1,$2,$3,$4,$5,$6,$7,$8) v";
        const run = async (query: string, values: unknown[]) => (await db.query(query, values)).rows[0].v;
        expect(await run(get, [foreign, subscription])).toBeNull();
        expect(await run(get, [org, subscription])).toMatchObject({ runtime_enabled: false, entries: [] });
        const contract = (await run(commercial, [org, subscription])).contract;
        for (const [kind, quantity] of [
          ["lite", 1],
          ["billing", 0],
        ] as const) {
          expect(await run(prep, [subscription, version, kind, null, quantity])).toBe("prepared");
          expect(await run(approve, [org, subscription, kind, version, quantity, null, contract, true])).toBe(
            "approved",
          );
        }
        const review = await run(get, [org, subscription]);
        expect(review.runtime_enabled).toBe(false);
        const liteAt = review.entries.find((e: { license_key: string }) => e.license_key === "lite").approved_at;
        const noBillingAt = review.entries.find(
          (e: { license_key: string }) => e.license_key === "billing",
        ).approved_at;
        await expectDbError(db, mark, [org, subscription, version, "lite", liteAt, false, true, false], /invalid/i);
        expect(await run(mark, [foreign, subscription, version, "lite", liteAt, false, true, true])).toBe(
          "unavailable",
        );
        expect(await run(mark, [org, subscription, randomUUID(), "lite", liteAt, false, true, true])).toBe("conflict");
        expect(await run(mark, [org, subscription, version, "lite", "2000-01-01", false, true, true])).toBe(
          "not_approved",
        );
        expect(await run(mark, [org, subscription, version, "billing", noBillingAt, false, true, true])).toBe(
          "not_approved",
        );
        expect(await run(mark, [org, subscription, version, "lite", liteAt, false, true, true])).toBe(
          "opt_in_recorded",
        );
        expect(await run(mark, [org, subscription, version, "lite", liteAt, false, true, true])).toBe("conflict");
        expect(await run(get, [org, subscription])).toMatchObject({
          runtime_enabled: false,
          entries: expect.arrayContaining([expect.objectContaining({ license_key: "lite", opt_in_recorded: true })]),
        });
        expect(await run(mark, [org, subscription, version, "lite", liteAt, true, false, true])).toBe("opt_in_revoked");
        expect(await run(mark, [org, subscription, version, "lite", liteAt, false, true, true])).toBe(
          "opt_in_recorded",
        );
        await run(prep, [subscription, version, "lite", 1, 2]);
        expect(
          (await run(get, [org, subscription])).entries.some((e: { opt_in_recorded: boolean }) => e.opt_in_recorded),
        ).toBe(false);
        for (const [who, aal] of [
          [admin, "aal1"],
          [tenant, "aal2"],
        ]) {
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: who, role: "authenticated", aal }),
          ]);
          await expectDbError(db, get, [org, subscription], /permission|forbidden/i);
        }
        await db.query("reset role");
        expect(
          (
            await db.query("select license_key from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              member,
            ])
          ).rows,
        ).toEqual([{ license_key: "full" }]);
        await expectDbError(
          db,
          "update organization_memberships set license_key='lite' where organization_id=$1 and user_id=$2",
          [org, member],
          /supported_license/i,
        );
        const foreignOwner = await userId("owner@oasis.dev");
        await db.query("update public.organizations set owner_user_id=null where id=$1", [foreign]);
        await expectDbError(
          db,
          "update public.organization_memberships set license_key='billing' where organization_id=$1 and user_id=$2",
          [foreign, foreignOwner],
          /at least one active administrator/i,
        );
        expect(
          (
            await db.query(
              "select count(*)::int v from public.audit_logs where organization_id=$1 and action='subscription.restricted_launch_review_changed'",
              [org],
            )
          ).rows[0].v,
        ).toBe(3);
      },
    );
  });
});
