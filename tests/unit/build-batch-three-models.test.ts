import { describe, expect, it } from "vitest";
import { approvalDue } from "@/features/approvals/approval-timing-model";
import {
  automationFromTemplate,
  automationTemplateKey,
  automationTemplates,
} from "@/features/automation/automation-templates";
import { credentialState } from "@/features/settings/integration-directory-model";
import { notificationDestination } from "@/features/shell/workspace-notification-model";
import { undecided } from "@/features/team/access-review-model";
import { automationSchema } from "@/lib/validation/schemas";

describe("batch three models", () => {
  it("counts only active members without a decision", () => {
    const item = (active: boolean, decision: "keep" | null) => ({
      membership: "x",
      name: "x",
      role: "x",
      current_role: null,
      active,
      decision,
      decided_by: null,
      mine: false,
    });
    expect(
      undecided({ id: "x", started_at: "x", items: [item(true, null), item(false, null), item(true, "keep")] }),
    ).toBe(1);
  });
  it("marks an approval late at its deadline and stays silent without one", () => {
    const at = "2026-12-01T00:00:00Z";
    expect(approvalDue(at, 24, new Date("2026-12-01T23:59:59Z"))).toMatchObject({ late: false });
    expect(approvalDue(at, 24, new Date("2026-12-02T00:00:00Z"))).toMatchObject({ late: true });
    expect(approvalDue(at, null, new Date())).toBeNull();
    expect(approvalDue("bad", 24, new Date())).toBeNull();
  });
  it("classifies recorded credential dates", () => {
    const today = "2026-12-26";
    expect([null, today, "2027-01-09", "2027-01-10"].map((d) => credentialState(d, today))).toEqual([
      "unknown",
      "expired",
      "soon",
      "valid",
    ]);
  });
  it("offers only valid templates that start switched off", () => {
    for (const key of Object.keys(automationTemplates)) {
      const value = automationFromTemplate(automationTemplateKey(key)!, "Name", "Text");
      expect(automationSchema.parse(value).is_active).toBe(false);
    }
    expect(automationTemplateKey("toString")).toBeNull();
  });
  it("opens approval and integration notices only with permission", () => {
    const ctx = (permissions: Record<string, string>) =>
      ({
        permissions,
        role: { is_superuser: false },
        modules: ["quotations"],
        accessLevel: "write",
      }) as unknown as Parameters<typeof notificationDestination>[1];
    expect(notificationDestination("/app/approvals", ctx({ "quotations.read": "own" }))).toEqual({
      href: "/app/approvals",
    });
    expect(notificationDestination("/app/settings/integrations", ctx({}))).toBeNull();
  });
});
