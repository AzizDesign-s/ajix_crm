import { describe, expect, it } from "vitest";
import { decidePlatformAccess } from "@/lib/auth/platform-decision";
import type { AccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";

const staff: NonNullable<AccessSummary["platform"]> = {
  role_key: "support",
  role_name: "Support",
  status: "active",
  mfa_required: true,
  permissions: ["audit.read"],
};

const session: AccessSummary = {
  user_id: "qa-operator",
  email: "qa-operator@example.test",
  full_name: "QA Operator",
  locale: "en",
  theme: "system",
  aal: "aal2",
  platform: staff,
  organizations: [],
};

describe("platform admission decision", () => {
  it("distinguishes signed-out users and customer-only members", () => {
    expect(decidePlatformAccess(null).kind).toBe("signed_out");
    const tenant = {
      ...session,
      platform: null,
      organizations: [
        {
          id: "qa-org",
          name: "QA workspace",
          slug: "qa-workspace",
          status: "active",
          role_name: "Organization Admin",
          membership_status: "active",
          access_level: "write" as const,
        },
      ],
    };
    expect(decidePlatformAccess(tenant).kind).toBe("not_staff");
  });

  it.each(["invited", "deactivated", "suspended"])(
    "does not admit %s staff regardless of listed capabilities",
    (status) => {
      expect(decidePlatformAccess({ ...session, platform: { ...staff, status } }).kind).toBe("not_staff");
    },
  );

  it("requires enrolled MFA even for staff with platform-wide permission", () => {
    const platform = { ...staff, permissions: ["platform.all"] };
    expect(decidePlatformAccess({ ...session, aal: "aal1", platform }).kind).toBe("mfa_required");
    expect(decidePlatformAccess({ ...session, platform }).kind).toBe("allowed");
  });

  it("retains only exact assigned capability and existing optional MFA semantics", () => {
    const decision = decidePlatformAccess({ ...session, aal: "aal1", platform: { ...staff, mfa_required: false } });
    expect(decision.kind).toBe("allowed");
    if (decision.kind !== "allowed") return;
    expect(decision.access).not.toHaveProperty("email");
    expect(canPlatform(decision.access, "audit.read")).toBe(true);
    expect(canPlatform(decision.access, "audit.export")).toBe(false);
    expect(canPlatform(decision.access, "audit")).toBe(false);
    expect(canPlatform(decision.access, "settings.manage")).toBe(false);
  });
});
