import { describe, expect, it } from "vitest";
import {
  latestOrganizationSubscription,
  organizationContactSchema,
  organizationTab,
  parseOrganizations,
} from "@/features/platform/organization-admin-model";

describe("organization administration", () => {
  it("guards tabs and accepts only allow-listed directory statuses", () => {
    expect(organizationTab("billing", ["overview", "modules"])).toBe("overview");
    expect(organizationTab("modules", ["overview", "modules"])).toBe("modules");
    expect(parseOrganizations({ status: "invalid", sort: "industry" })).toMatchObject({
      status: undefined,
      sort: "created_at",
    });
    expect(parseOrganizations({ status: "offboarding", sort: "name", dir: "asc" })).toMatchObject({
      status: "offboarding",
      sort: "name",
      direction: "asc",
    });
  });
  it("prefers a current subscription and picks deterministic recent history otherwise", () => {
    const old = { id: "1", created_at: "2025-12-01", status: "expired" };
    const recent = { id: "2", created_at: "2026-08-12", status: "cancelled" };
    const current = { id: "3", created_at: "2026-07-03", status: "suspended" };
    expect(latestOrganizationSubscription([old, current, recent])).toEqual(current);
    expect(latestOrganizationSubscription([old, recent])).toEqual(recent);
    expect(latestOrganizationSubscription([])).toBeUndefined();
  });
  it("validates contact details while rejecting status, currency and tenant identity changes", () => {
    expect(organizationContactSchema.safeParse({ name: "Acme CRM", contact_email: "invalid" }).success).toBe(false);
    expect(organizationContactSchema.safeParse({ name: "Acme CRM", status: "active" }).success).toBe(false);
    expect(organizationContactSchema.safeParse({ name: "Acme CRM", currency: "AED" }).success).toBe(false);
    expect(organizationContactSchema.parse({ name: "  Acme CRM ", contact_email: "Admin@Example.COM" })).toMatchObject({
      name: "Acme CRM",
      contact_email: "admin@example.com",
    });
  });
});
