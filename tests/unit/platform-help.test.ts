import { describe, expect, it } from "vitest";
import { platformHelpGuides } from "@/features/platform/platform-help-model";
import type { PlatformAccess } from "@/lib/permissions";

const access = (permissions: string[]): PlatformAccess => ({
  userId: "test",
  roleKey: "test",
  roleName: "Test",
  permissions,
});

describe("platform help", () => {
  it("only shows workflow content and links allowed by the platform role", () => {
    expect(platformHelpGuides(access([]), "en")).toEqual([]);
    expect(platformHelpGuides(access(["support.read"]), "en").map(({ href }) => href)).toEqual(["/admin/support"]);
    expect(platformHelpGuides(access(["platform.all"]), "en")).toHaveLength(5);
  });
  it("uses Arabic copy while keeping the authorized destination", () => {
    const [guide] = platformHelpGuides(access(["audit.read"]), "ar");
    expect(guide?.title).toBe("مراجعة سجل التدقيق");
    expect(guide?.href).toBe("/admin/audit");
  });
});
