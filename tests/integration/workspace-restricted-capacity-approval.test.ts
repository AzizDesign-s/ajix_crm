import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_restricted_approval_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("dormant restricted seat approvals", () => {
  it("binds review to tenant, current version and contract without assigning or billing", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const admin = await userId("admin@ajix.dev"),
      owner = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev");
    let subscription = "",
      version = "",
      memberId = "",
      ownerId = "",
      original: unknown,
      fullSeats: unknown;
    await withSetup(
      async (db) => {
        const {
          rows: [s],
        } = await db.query(
          "select id,package_version_id,price,user_limit,billing_cycle from subscriptions where organization_id=$1 and status in ('active','trialing','grace','suspended')",
          [org],
        );
        subscription = s.id;
        version = s.package_version_id;
        original = { price: s.price, user_limit: s.user_limit, billing_cycle: s.billing_cycle };
        fullSeats = (await db.query("select private.workspace_seat_summary($1) v", [org])).rows[0].v;
        memberId = (
          await db.query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            member,
          ])
        ).rows[0].id;
        ownerId = (
          await db.query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            owner,
          ])
        ).rows[0].id;
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity,monthly_price_minor) values($1,'lite',10,1500),($1,'billing',1,0) on conflict(package_version_id,license_key) do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const read = "select public.review_restricted_license_capacity($1,$2) v";
        const prep = "select public.prepare_restricted_license_capacity($1,$2,$3,$4,$5,true) v";
        const review = "select public.review_restricted_member_assignment($1,$2,$3,$4) v";
        const approve = "select public.approve_restricted_license_capacity($1,$2,$3,$4,$5,$6,$7,$8) v";
        const result = async (sql: string, params: unknown[]) => (await db.query(sql, params)).rows[0].v;
        const contract = (await result(read, [org, subscription])).contract;
        expect(await result(read, [foreign, subscription])).toBeNull();
        expect(await result(review, [org, subscription, memberId, "lite"])).toBe("not_approved");
        expect(await result(review, [org, subscription, ownerId, "lite"])).toBe("protected_member");
        expect(await result(review, [foreign, subscription, memberId, "lite"])).toBe("unavailable");
        await result(prep, [subscription, version, "lite", null, 1]);
        await result(prep, [subscription, version, "billing", null, 0]);
        await expectDbError(db, approve, [org, subscription, "lite", version, 1, null, contract, false], /invalid/i);
        expect(await result(approve, [org, subscription, "lite", randomUUID(), 1, null, contract, true])).toBe(
          "conflict",
        );
        expect(await result(approve, [org, subscription, "lite", version, 2, null, contract, true])).toBe("conflict");
        expect(
          await result(approve, [org, subscription, "lite", version, 1, null, { ...contract, price: 999999 }, true]),
        ).toBe("conflict");
        expect(await result(approve, [foreign, subscription, "lite", version, 1, null, contract, true])).toBe(
          "unavailable",
        );
        expect(await result(approve, [org, subscription, "lite", version, 1, null, contract, true])).toBe("approved");
        expect(await result(approve, [org, subscription, "lite", version, 1, 1, contract, true])).toBe("unchanged");
        expect(await result(approve, [org, subscription, "billing", version, 0, null, contract, true])).toBe(
          "approved",
        );
        expect(await result(read, [org, subscription])).toMatchObject({
          launch_enabled: false,
          terms: expect.arrayContaining([expect.objectContaining({ license_key: "lite", approved_quantity: 1 })]),
        });
        expect(await result(review, [org, subscription, memberId, "billing"])).toBe("over_capacity");
        expect(await result(review, [org, subscription, memberId, "lite"])).toBe("launch_disabled");
        expect(await result(review, [org, subscription, ownerId, "lite"])).toBe("protected_member");
        await result(prep, [subscription, version, "lite", 1, 2]);
        await result(prep, [subscription, version, "lite", 2, 1]);
        expect(await result(review, [org, subscription, memberId, "lite"])).toBe("not_approved");
        expect(
          (await db.query("select price,user_limit,billing_cycle from subscriptions where id=$1", [subscription]))
            .rows[0],
        ).toEqual(original);
        expect(
          (
            await db.query(
              "select count(*)::int v from public.audit_logs where organization_id=$1 and action='subscription.restricted_capacity_approved'",
              [org],
            )
          ).rows[0].v,
        ).toBe(2);
        await db.query("reset role");
        expect((await db.query("select private.workspace_seat_summary($1) v", [org])).rows[0].v).toEqual(fullSeats);
        await expectDbError(
          db,
          "update organization_memberships set license_key='lite' where id=$1",
          [memberId],
          /supported_license/i,
        );
        await db.query("update subscriptions set price=price+1 where id=$1", [subscription]);
        expect(
          (
            await db.query(
              "select count(*)::int v from private.subscription_restricted_capacity_approvals where subscription_id=$1 and is_current",
              [subscription],
            )
          ).rows[0].v,
        ).toBe(0);
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: admin, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, read, [org, subscription], /permission|forbidden/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, read, [org, subscription], /permission|forbidden/i);
      },
    );
  });
});
