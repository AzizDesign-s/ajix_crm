import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_full_seat_impact_qa",
);
afterAll(closePool);

describe.skipIf(!enabled)("Full seat impact without fabricated pricing", () => {
  it("uses actual active/reserved counts and renewal; reference and scalar prices never yield a monetary estimate", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      staff = await userId("admin@ajix.dev");
    let sub = "",
      current = 0,
      expectedActive = 0,
      expectedReserved = 0;
    await withSetup(
      async (db) => {
        const row = (
          await db.query(
            "select id,package_version_id,currency from public.subscriptions where organization_id=$1 and status='active'",
            [org],
          )
        ).rows[0];
        sub = row.id;
        await db.query(
          "update public.subscriptions set current_period_end=now()+interval '12 days',price=399.99,user_limit=50 where id=$1",
          [sub],
        );
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity,monthly_price_minor) values($1,'full',20,5999) on conflict do nothing",
          [row.package_version_id],
        );
        const role = (
          await db.query(
            "select id from public.organization_roles where organization_id=$1 and not is_superuser limit 1",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "select private.create_invitation_row('organization',$1,$2,'Synthetic seat preview',$3,null,null)",
          [org, randomUUID() + "@example.test", role],
        );
        const counts = (await db.query("select private.workspace_seat_summary($1) v", [org])).rows[0].v;
        expectedActive = counts.active;
        expectedReserved = counts.reserved;
        current = expectedActive + expectedReserved + 1;
        await db.query(
          "insert into private.subscription_full_capacity(subscription_id,package_version_id,capacity,configured_by) values($1,$2,$3,$4) on conflict(subscription_id) do update set capacity=excluded.capacity",
          [sub, row.package_version_id, current, staff],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const p = "select public.preview_full_seat_request_impact($1,$2,$3,$4) v";
        const run = async (params: unknown[]) => (await db.query(p, params)).rows[0].v;
        const plus = await run(["workspace", org, "increase", 2]);
        expect(plus).toMatchObject({
          pricing: "quote_required",
          current_active: expectedActive,
          current_reserved: expectedReserved,
          effective_limit: current,
          projected_limit: current + 2,
          projected_shortfall: 0,
          projection_state: "illustrative",
          renewal_at: expect.any(String),
          currency: "AED",
        });
        for (const field of ["price", "unit_price", "monthly_price_minor", "proration"])
          expect(plus).not.toHaveProperty(field);
        expect(await run(["workspace", org, "reduce_at_renewal", 2])).toMatchObject({
          projected_limit: current - 2,
          projected_shortfall: 1,
        });
        expect(await run(["workspace", org, "reduce_at_renewal", current + 1])).toMatchObject({
          projected_limit: null,
          projection_state: "exceeds_limit",
        });
        await expectDbError(db, p, ["workspace", other, "increase", 1], /permission/i);
        await expectDbError(db, p, ["platform", sub, "increase", 1], /permission/i);
        await expectDbError(db, p, ["workspace", org, "increase", 0], /invalid/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: staff, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await run(["platform", sub, "reduce_at_renewal", 2])).toMatchObject({
          projected_limit: current - 2,
          projected_shortfall: 1,
          pricing: "quote_required",
        });
        expect(await run(["platform", randomUUID(), "increase", 1])).toBeNull();
        await db.query("reset role");
        expect((await db.query("select price::text v from public.subscriptions where id=$1", [sub])).rows[0].v).toBe(
          "399.99",
        );
        await db.query("update public.subscriptions set current_period_end=null,user_limit=null where id=$1", [sub]);
        await db.query("delete from private.subscription_full_capacity where subscription_id=$1", [sub]);
        await db.query("set local role authenticated");
        expect(await run(["platform", sub, "reduce_at_renewal", 2])).toMatchObject({
          renewal_at: null,
          projected_limit: null,
          projection_state: "renewal_unavailable",
        });
        expect(await run(["platform", sub, "increase", 2])).toMatchObject({
          effective_limit: null,
          projected_limit: null,
          projection_state: "no_numeric_limit",
        });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await run(["workspace", org, "increase", 2])).toMatchObject({ pricing: "quote_required" });
      },
    );
  });
});
