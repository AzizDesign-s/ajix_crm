import { describe, expect, it } from "vitest";
import { auditActionLabel } from "@/features/platform/audit-action-label";

describe("audit action words", () => {
  it("turns codes into a sentence", () => {
    expect(auditActionLabel("quotation.expired", "en")).toBe("Quotation expired");
    expect(auditActionLabel("organization_memberships.update", "en")).toBe("Organization memberships updated");
    expect(auditActionLabel("workspace.goal.removed", "en")).toBe("Workspace goal removed");
  });
  it("uses Arabic words only when every part is known", () => {
    expect(auditActionLabel("quotation.expired", "ar")).toBe("عرض السعر: انتهت الصلاحية");
    expect(auditActionLabel("workspace.goal.removed", "ar")).toBe("هدف مساحة العمل: إزالة");
    expect(auditActionLabel("workspace.unknown_part.removed", "ar")).toBeNull();
    expect(auditActionLabel("quotation.unheard_of", "ar")).toBeNull();
  });
  it("does not invent words for a bare code", () => {
    expect(auditActionLabel("login", "en")).toBeNull();
    expect(auditActionLabel("", "en")).toBeNull();
  });
});
