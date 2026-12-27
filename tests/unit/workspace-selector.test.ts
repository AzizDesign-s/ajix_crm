import { describe, expect, it } from "vitest";
import { workspaceChoices, workspacePlatformDestination } from "@/lib/auth/workspace-selector";
import type { AccessSummary, OrgSummary } from "@/lib/auth/session";

const org: OrgSummary = {
  id: "one",
  name: "One",
  slug: "one",
  status: "active",
  role_name: "Employee",
  membership_status: "active",
  access_level: "write",
};
const user: AccessSummary = {
  user_id: "person",
  email: "staff@example.test",
  full_name: null,
  locale: "en",
  theme: "system",
  aal: "aal1",
  organizations: [],
  platform: {
    role_key: "staff",
    role_name: "Staff",
    status: "active",
    mfa_required: true,
    permissions: ["dashboard.read"],
  },
};

describe("workspace selector presentation", () => {
  it("projects only active memberships with usable read or write access", () => {
    expect(
      workspaceChoices([
        org,
        { ...org, id: "read", access_level: "read", role_name: "Reviewer" },
        { ...org, id: "locked", access_level: "none" },
        { ...org, id: "inactive", membership_status: "deactivated" },
      ]),
    ).toEqual([
      { id: "one", name: "One", role: "Employee", access: "write" },
      { id: "read", name: "One", role: "Reviewer", access: "read" },
    ]);
  });
  it("only points valid staff with dashboard access at the protected platform or its MFA entry", () => {
    expect(workspacePlatformDestination(user)).toBe("/mfa?next=%2Fadmin");
    expect(workspacePlatformDestination({ ...user, aal: "aal2" })).toBe("/admin");
    expect(
      workspacePlatformDestination({ ...user, platform: { ...user.platform!, permissions: ["audit.read"] } }),
    ).toBeUndefined();
    expect(
      workspacePlatformDestination({ ...user, platform: { ...user.platform!, status: "deactivated" } }),
    ).toBeUndefined();
    expect(workspacePlatformDestination({ ...user, platform: null })).toBeUndefined();
  });
});
