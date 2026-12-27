import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
import { restrictedSeatSummary } from "@/features/platform/workspace-restricted-seat-summary-model";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("restricted owner seat pool summary", () => {
  it("separates approved-but-not-enabled quantity from usable seats and withholds other tenants and unprivileged viewers", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      admin = await userId("admin@ajix.dev"),
      owner = await userId("owner@falcon.dev"),
      employee = await userId("sara@falcon.dev");
    const recipient = randomUUID(),
      billingRecipient = randomUUID();
    let role = "";
    let subscription = "",
      version = "";
    let original: unknown;
    await withSetup(
      async (db) => {
        const s = (
          await db.query(
            "select id,package_version_id,price,user_limit,billing_cycle from public.subscriptions where organization_id=$1 and status in ('active','trialing','grace','suspended')",
            [org],
          )
        ).rows[0];
        subscription = s.id;
        version = s.package_version_id;
        original = { price: s.price, user_limit: s.user_limit, billing_cycle: s.billing_cycle };
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, employee],
          )
        ).rows[0].role_id;
        await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,$4,now())", [
          recipient,
          recipient + "@example.test",
          billingRecipient,
          billingRecipient + "@example.test",
        ]);
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity,monthly_price_minor) values($1,'lite',10,1500),($1,'billing',1,0) on conflict(package_version_id,license_key) do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const act = async (user: string) => {
          await db.query("set local role authenticated");
          return db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const read = async () =>
          (await db.query("select public.workspace_restricted_seat_summary($1) as v", [org])).rows[0].v;
        await act(owner);
        const initial = restrictedSeatSummary(await read());
        expect(initial?.pools.find((p) => p.license === "lite")).toMatchObject({ approved: null, available: null });
        await expectDbError(db, "select public.workspace_restricted_seat_summary($1)", [other], /permission/i);
        await act(admin);
        const contract = (
          await db.query("select public.review_restricted_license_capacity($1,$2) v", [org, subscription])
        ).rows[0].v.contract;
        await db.query("select public.prepare_restricted_license_capacity($1,$2,$3,$4,$5,true)", [
          subscription,
          version,
          "lite",
          null,
          2,
        ]);
        expect(
          (
            await db.query("select public.approve_restricted_license_capacity($1,$2,$3,$4,$5,$6,$7,$8) as v", [
              org,
              subscription,
              "lite",
              version,
              2,
              null,
              contract,
              true,
            ])
          ).rows[0].v,
        ).toBe("approved");
        await act(owner);
        const result = restrictedSeatSummary(await read());
        expect(result?.pools.find((p) => p.license === "lite")).toMatchObject({
          approved: 2,
          active: 0,
          reserved: 0,
          available: null,
          armed: false,
        });
        expect(result?.pools.find((p) => p.license === "billing")).toMatchObject({ approved: null, available: null });
        await act(admin);
        await db.query("select public.prepare_restricted_license_capacity($1,$2,'billing',null,1,true)", [
          subscription,
          version,
        ]);
        expect(
          (
            await db.query("select public.approve_restricted_license_capacity($1,$2,'billing',$3,1,null,$4,true) v", [
              org,
              subscription,
              version,
              contract,
            ])
          ).rows[0].v,
        ).toBe("approved");
        const review = (
          await db.query("select public.read_restricted_license_launch_review($1,$2) as v", [org, subscription])
        ).rows[0].v;
        const approvals = Object.fromEntries(
          review.entries.map((entry: { license_key: string; approved_at: string }) => [
            entry.license_key,
            entry.approved_at,
          ]),
        );
        for (const kind of ["lite", "billing"]) {
          expect(
            (
              await db.query(
                "select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) as v",
                [org, subscription, version, kind, approvals[kind]],
              )
            ).rows[0].v,
          ).toBe("opt_in_recorded");
        }
        // Synthetic runtime only inside this rolled-back fictional fixture.
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await act(admin);
        const issue = "select public.issue_restricted_license_link($1,$2,$3,$4,$5,$6,$7,$8,true) as v";
        const liteLink = (
          await db.query(issue, [
            org,
            subscription,
            version,
            role,
            "lite",
            approvals.lite,
            recipient + "@example.test",
            false,
          ])
        ).rows[0].v;
        const billingLink = (
          await db.query(issue, [
            org,
            subscription,
            version,
            role,
            "billing",
            approvals.billing,
            billingRecipient + "@example.test",
            false,
          ])
        ).rows[0].v;
        expect(liteLink.status).toBe("issued");
        expect(billingLink.status).toBe("issued");
        await act(owner);
        const reserved = restrictedSeatSummary(await read());
        expect(reserved?.pools.find((p) => p.license === "lite")).toMatchObject({
          approved: 2,
          active: 0,
          reserved: 1,
          available: 1,
        });
        expect(reserved?.pools.find((p) => p.license === "billing")).toMatchObject({
          approved: 1,
          active: 0,
          reserved: 1,
          available: 0,
        });
        await act(recipient);
        expect(
          (await db.query("select public.accept_restricted_license_link($1) as v", [liteLink.token])).rows[0].v.status,
        ).toBe("accepted");
        await act(billingRecipient);
        expect(
          (await db.query("select public.accept_restricted_license_link($1) as v", [billingLink.token])).rows[0].v
            .status,
        ).toBe("accepted");
        await act(owner);
        const assigned = restrictedSeatSummary(await read());
        expect(assigned?.pools.find((p) => p.license === "lite")).toMatchObject({
          approved: 2,
          active: 1,
          reserved: 0,
          available: 1,
        });
        expect(assigned?.pools.find((p) => p.license === "billing")).toMatchObject({
          approved: 1,
          active: 1,
          reserved: 0,
          available: 0,
        });
        await act(employee);
        await expectDbError(db, "select public.workspace_restricted_seat_summary($1)", [org], /permission/i);
        await db.query("reset role");
        expect(
          (
            await db.query("select price,user_limit,billing_cycle from public.subscriptions where id=$1", [
              subscription,
            ])
          ).rows[0],
        ).toEqual(original);
      },
    );
  });
});
