import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_restricted_inquiries_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("manual restricted capacity inquiries", () => {
  it("keeps customer requests separate from Full, entitlement, contract and runtime state", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev"),
      staff = await userId("admin@ajix.dev");
    let sub = "",
      version = "";
    await withSetup(
      async (db) => {
        const s = (
          await db.query(
            "select id,package_version_id from public.subscriptions where organization_id=$1 and status='active'",
            [org],
          )
        ).rows[0];
        sub = s.id;
        version = s.package_version_id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const req = "select public.request_workspace_restricted_capacity($1,$2,$3,$4,$5) v";
        const own = "select public.workspace_restricted_capacity_requests($1) v";
        const platform = "select public.platform_restricted_capacity_requests($1,$2) v";
        const audit = "select public.review_workspace_restricted_capacity($1,$2,$3,$4) v";
        const cancel = "select public.cancel_workspace_restricted_capacity($1,$2) v";
        const run = async (q: string, v: unknown[]) => (await db.query(q, v)).rows[0].v;
        const actor = async (id: string, aal: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        await db.query("reset role");
        const snapshot =
          "select (select to_jsonb(s) from public.subscriptions s where id=$1) contract,(select count(*) from private.subscription_restricted_capacity where subscription_id=$1)::int prepared,(select count(*) from private.subscription_restricted_capacity_approvals where subscription_id=$1)::int approved,(select count(*) from private.restricted_license_launch_review where subscription_id=$1)::int armed,(select enabled from private.restricted_license_runtime where singleton) runtime,(select count(*) from public.billing_invoices where subscription_id=$1)::int invoices";
        const before = (await db.query(snapshot, [sub])).rows[0];
        await actor(owner, "aal1");
        await expectDbError(db, req, [org, sub, version, "lite", 3], /permission/i);
        await actor(member, "aal2");
        await expectDbError(db, req, [org, sub, version, "lite", 3], /permission/i);
        await actor(owner, "aal2");
        await expectDbError(db, req, [foreign, sub, version, "lite", 3], /permission/i);
        await expectDbError(db, req, [org, sub, version, "billing", 2], /invalid/i);
        await expectDbError(db, req, [org, sub, version, "full", 1], /invalid/i);
        expect(await run(req, [org, sub, randomUUID(), "lite", 3])).toBe("conflict");
        expect(await run(req, [org, sub, version, "lite", 3])).toBe("requested");
        expect(await run(req, [org, sub, version, "lite", 4])).toBe("duplicate");
        expect(await run(req, [org, sub, version, "billing", 1])).toBe("requested");
        expect(await run("select public.request_organization_license_change($1,'increase',2) v", [org])).toBe(
          "requested",
        );
        const change = await run(own, [org]);
        expect(change.rows).toHaveLength(2);
        const lite = change.rows.find((r: { license_key: string }) => r.license_key === "lite");
        const bill = change.rows.find((r: { license_key: string }) => r.license_key === "billing");
        expect(lite).toMatchObject({ requested_total: 3, status: "pending", current_version: true });
        expect(lite).not.toHaveProperty("requested_by");
        expect(await run(cancel, [org, bill.id])).toBe("cancelled");
        await expectDbError(db, audit, [org, sub, lite.id, "reviewed"], /permission/i);
        await actor(staff, "aal2");
        expect(await run(platform, [foreign, sub])).toBeNull();
        expect(await run(platform, [org, sub])).toMatchObject({
          rows: expect.arrayContaining([expect.objectContaining({ id: lite.id, status: "pending" })]),
        });
        expect(await run(audit, [org, sub, lite.id, "reviewed"])).toBe("reviewed");
        expect(await run(audit, [org, sub, lite.id, "declined"])).toBe("not_pending");
        await actor(owner, "aal2");
        expect(await run(own, [org])).toMatchObject({
          rows: expect.arrayContaining([expect.objectContaining({ id: lite.id, status: "reviewed" })]),
        });
        await db.query("reset role");
        expect((await db.query(snapshot, [sub])).rows[0]).toEqual(before);
      },
    );
  });
});
