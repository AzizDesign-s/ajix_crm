import { describe, expect, it } from "vitest";
import { sessionSecurity } from "@/features/platform/security-center";

describe("security center session and requirement labels", () => {
  it("separates optional MFA policy from a higher-assurance session", () => {
    expect(sessionSecurity("aal2", false)).toEqual({ assurance: "aal2", requirement: "optional" });
  });
  it("does not let an account requirement stand in for verified session assurance", () => {
    expect(sessionSecurity("aal1", true)).toEqual({ assurance: "aal1", requirement: "required" });
  });
  it("does not infer a positive or negative status from unknown input", () => {
    expect(sessionSecurity(null, "false")).toEqual({ assurance: "unknown", requirement: "unknown" });
  });
});
