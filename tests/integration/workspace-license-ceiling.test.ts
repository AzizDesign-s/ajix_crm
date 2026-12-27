import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, getPool, orgId, TEST_DATABASE_URL } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace license permission ceiling", () => {
  it("caps Lite to explicitly granted own work and denies unknown capabilities", async () => {
    const query = async (license: string, permission: string, granted: string | null) =>
      (
        await getPool().query("select private.workspace_license_scope_ceiling($1,$2,$3::public.record_scope) scope", [
          license,
          permission,
          granted,
        ])
      ).rows[0].scope;
    for (const permission of ["activities.read", "activities.update", "calendar.read"]) {
      expect(await query("lite", permission, "all")).toBe("own");
      expect(await query("lite", permission, "team")).toBe("own");
      expect(await query("lite", permission, null)).toBeNull();
    }
    for (const permission of [
      "activities.create",
      "roles.manage",
      "team.manage",
      "support.read",
      "leads.read",
      "notifications.read",
      "profile.read",
    ]) {
      expect(await query("lite", permission, "all")).toBeNull();
    }
    expect(await query("unknown", "activities.read", "all")).toBeNull();
    expect(await query("full", "roles.manage", "team")).toBe("team");
  });

  it("separates future customer billing keys from platform permissions and requires an explicit grant", async () => {
    const query = async (permission: string, granted: string | null) =>
      (
        await getPool().query(
          "select private.workspace_license_scope_ceiling('billing',$1,$2::public.record_scope) scope",
          [permission, granted],
        )
      ).rows[0].scope;
    for (const key of ["workspace_billing.read", "workspace_billing.request"]) {
      expect(await query(key, "all")).toBe("all");
      expect(await query(key, null)).toBeNull();
    }
    for (const key of [
      "billing.read",
      "workspace_billing.manage",
      "workspace_billing.pay",
      "roles.manage",
      "leads.read",
    ]) {
      expect(await query(key, "all")).toBeNull();
    }
  });

  it("keeps Full role scope and tenant boundary unchanged", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect((await db.query("select private.permission_scope($1,'roles.manage') scope", [org])).rows[0].scope).toBe(
        "all",
      );
      expect(
        (await db.query("select private.permission_scope($1,'roles.manage') scope", [other])).rows[0].scope,
      ).toBeNull();
    });
    await asUser({ email: "manager@falcon.dev" }, async (db) => {
      expect((await db.query("select private.permission_scope($1,'leads.read') scope", [org])).rows[0].scope).toBe(
        "team",
      );
    });
  });
});
