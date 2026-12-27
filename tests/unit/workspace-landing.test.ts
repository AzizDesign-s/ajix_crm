import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { moduleOfPermission, type WorkspaceContext } from "@/lib/permissions";
import { authorizedWorkspaceNavigation } from "@/config/navigation";
import { availableGoShortcuts } from "@/components/layouts/command-shortcuts-model";
import { availableLandingKeys, landingRoutes, resolveLandingKey } from "@/features/profile/workspace-landing-model";

const ctx = (modules: string[], permissions: WorkspaceContext["permissions"]) => ({
  accessLevel: "read" as const,
  modules,
  permissions,
  role: { is_superuser: false, name: "Custom role" } as WorkspaceContext["role"],
});

describe("permission-aware workspace landing preference", () => {
  it("restricts every choice to the current entitled route and preserves an explicit authorized dashboard", () => {
    const own = ctx(["activities", "leads"], {
      "dashboard.read": "all",
      "activities.read": "own",
      "deals.read": "all",
    });
    expect(availableLandingKeys(own)).toEqual(["dashboard", "my_day", "my_tasks", "profile"]);
    expect(resolveLandingKey(null, own)).toBe("dashboard");
    expect(resolveLandingKey("dashboard", own)).toBe("dashboard");
    expect(landingRoutes[resolveLandingKey("my_tasks", own)].href).toBe("/app/activities?view=tasks");
  });

  it("resolves missing, revoked or malformed destinations to the first authorized route, never a denied dashboard", () => {
    for (const value of [undefined, null, "//other.invalid", "/app/deals", "__proto__", "leads", "my_tasks"]) {
      expect(resolveLandingKey(value, ctx(["activities"], {}))).toBe("profile");
      expect(resolveLandingKey(value, ctx(["activities"], { "activities.read": "own" }))).toBe(
        value === "my_tasks" ? "my_tasks" : "my_day",
      );
    }
    expect(resolveLandingKey("marketing", ctx(["reports"], { "reports.read": "all", "marketing.read": "all" }))).toBe(
      "reports",
    );
    expect(landingRoutes[resolveLandingKey("dashboard", ctx(["marketing"], { "marketing.read": "all" }))].href).toBe(
      "/app/marketing?tab=campaigns",
    );
    expect(resolveLandingKey("dashboard", ctx(["quotations"], { "quotations.read": "team" }))).toBe("quotations");
    expect(resolveLandingKey("dashboard", ctx([], { "audit.read": "all" }))).toBe("audit");
    expect(resolveLandingKey("profile", ctx(["leads"], { "dashboard.read": "all", "leads.read": "all" }))).toBe(
      "profile",
    );
    expect(availableLandingKeys({ ...ctx([], {}), accessLevel: "none" })).toEqual([]);
  });

  it("derives the dashboard and auditor sidebar links and shortcuts from the same current permissions", () => {
    const auditor = ctx(["reports"], { "reports.read": "all", "audit.read": "all" });
    const nav = authorizedWorkspaceNavigation(auditor);
    const items = nav.flatMap((group) => group.items);
    expect(items.map((item) => item.key)).toContain("audit");
    expect(items.map((item) => item.key)).not.toContain("dashboard");
    expect(items.find((item) => item.key === "audit")?.href).toBe(landingRoutes.audit.href);
    expect(availableGoShortcuts(nav, false).some((item) => item.key === "d")).toBe(false);
    const admin = authorizedWorkspaceNavigation(
      ctx([], { "settings.manage": "all", "audit.read": "all", "dashboard.read": "all" }),
    ).flatMap((group) => group.items);
    expect(admin.map((item) => item.key)).toContain("dashboard");
    expect(admin.map((item) => item.key)).toContain("settings");
    expect(admin.map((item) => item.key)).not.toContain("audit");
    expect(authorizedWorkspaceNavigation({ ...auditor, accessLevel: "none" })).toEqual([]);
  });

  it("keeps the SQL route order, module and capability allowlist aligned exactly with the shared application metadata", () => {
    const sql = readFileSync(
      new URL("../../supabase/migrations/20260101012420_workspace_landing_role_routes.sql", import.meta.url),
      "utf8",
    );
    const rows = [...sql.matchAll(/\((\d+),'([^']+)',(?:'([^']+)'|null),(?:'([^']+)'|null)\)/g)].map((match) => [
      match[2],
      match[3] ?? null,
      match[4] ?? null,
    ]);
    expect(rows).toEqual(
      Object.entries(landingRoutes).map(([key, route]) => [
        key,
        route.permission ? moduleOfPermission(route.permission) : null,
        route.permission,
      ]),
    );
  });
});
