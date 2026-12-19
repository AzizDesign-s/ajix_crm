import { describe, expect, it } from "vitest";
import { canExportGovernance, governanceCsv } from "@/features/platform/governance-export";
import type { AccessSummary } from "@/lib/auth/session";

const activeRole = (permissions: string[]): NonNullable<AccessSummary["platform"]> => ({
  role_key: "test",
  role_name: "Test",
  status: "active",
  mfa_required: false,
  permissions,
});

describe("metadata-only workspace export", () => {
  it("requires both permissions for a verified, active platform session", () => {
    expect(canExportGovernance(null)).toBe(false);
    expect(canExportGovernance({ aal: "aal2", platform: null })).toBe(false);
    for (const permissions of [["settings.manage"], ["organizations.read"], []]) {
      expect(canExportGovernance({ aal: "aal2", platform: activeRole(permissions) })).toBe(false);
    }
    expect(canExportGovernance({ aal: "aal1", platform: activeRole(["platform.all"]) })).toBe(false);
    expect(
      canExportGovernance({ aal: "aal2", platform: { ...activeRole(["platform.all"]), status: "disabled" } }),
    ).toBe(false);
    expect(canExportGovernance({ aal: "aal2", platform: activeRole(["settings.manage", "organizations.read"]) })).toBe(
      true,
    );
    expect(canExportGovernance({ aal: "aal2", platform: activeRole(["platform.all"]) })).toBe(true);
  });
  it("exports exact metadata fields and never serializes contact, billing, or record fields", () => {
    const csv = governanceCsv([
      {
        id: "workspace-1",
        name: "Test workspace",
        slug: "test",
        status: "active",
        data_retention_until: null,
        created_at: "2026-12-19",
        contact_email: "private@example.test",
        invoices: "private amount",
        customers: [{ name: "private customer" }],
      },
    ]);
    expect(csv).toBe(
      "\uFEFFid,name,slug,status,data_retention_until,created_at\r\nworkspace-1,Test workspace,test,active,,2026-12-19",
    );
    expect(csv).not.toContain("private");
  });
  it("protects formulas, including values with leading whitespace", () => {
    const csv = governanceCsv([{ name: " =1+1", slug: "@formula", status: "active" }]);
    expect(csv).toContain("' =1+1");
    expect(csv).toContain("'@formula");
  });
});
