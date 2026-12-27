import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const suite = TEST_DATABASE_URL ? describe : describe.skip;
afterAll(closePool);
const call = "select * from public.workspace_module_availability($1)";
suite("workspace module eligibility", () => {
  it("distinguishes current entitlement and activation and refuses another tenant", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key in ('marketing','contacts')",
          [org],
        );
        await db.query(
          "insert into public.organization_module_entitlements(organization_id,module_key,grant_type) values($1,'customization','revoke') on conflict(organization_id,module_key) do update set grant_type='revoke',expires_at=null",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const rows = (await db.query(call, [org])).rows;
        expect(rows.length).toBe(14);
        expect(rows.find((m) => m.key === "marketing")).toMatchObject({
          entitled: true,
          configured: false,
          enabled: false,
        });
        expect(rows.find((m) => m.key === "customization")).toMatchObject({
          entitled: false,
          configured: true,
          enabled: false,
        });
        expect(rows.find((m) => m.key === "quotations")).toMatchObject({
          entitled: true,
          configured: true,
          enabled: false,
        });
        expect(rows.find((m) => m.key === "quotations").missing).toContain("contacts");
        expect(rows.find((m) => m.key === "pipelines")).toMatchObject({
          entitled: true,
          configured: true,
          enabled: false,
        });
        expect(rows.find((m) => m.key === "contacts").dependents).toContain("quotations");
        await expectDbError(db, call, [other], /forbid|permission/i);
      },
    );
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      await expectDbError(db, call, [org], /forbid|permission/i);
    });
  });
  it("fails closed for a cyclic dependency without deleting saved activations", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query("insert into public.module_dependencies(module_key,depends_on) values('contacts','quotations')");
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const rows = (await db.query(call, [org])).rows;
        for (const key of ["contacts", "quotations", "deals", "pipelines"]) {
          expect(rows.find((m) => m.key === key)).toMatchObject({ configured: true, entitled: true, enabled: false });
        }
        expect(rows.find((m) => m.key === "activities")).toMatchObject({ enabled: true });
      },
    );
  });
});
