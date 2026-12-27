import { expect, it } from "vitest";
import {
  canToggleWorkspaceModule,
  workspaceModuleAvailability,
} from "@/features/settings/workspace-module-availability-model";

const base = {
  key: "marketing",
  name: "Marketing",
  name_ar: null,
  description: null,
  category: "optional" as const,
  available: true,
  entitled: true,
  configured: false,
  enabled: false,
  missing: [],
  dependents: [],
};
it("uses current entitlement, not a prior activation row", () => {
  expect(canToggleWorkspaceModule(base, true)).toBe(true);
  expect(canToggleWorkspaceModule({ ...base, entitled: false }, true)).toBe(false);
  expect(canToggleWorkspaceModule({ ...base, available: false }, true)).toBe(false);
  expect(canToggleWorkspaceModule(base, false)).toBe(false);
});
it("respects activation prerequisites and can clear a stale activation only without dependents", () => {
  expect(canToggleWorkspaceModule({ ...base, missing: ["leads"] }, true)).toBe(false);
  expect(canToggleWorkspaceModule({ ...base, configured: true, entitled: false }, true)).toBe(true);
  expect(canToggleWorkspaceModule({ ...base, configured: true, dependents: ["other"] }, true)).toBe(false);
});
it("fails closed on unavailable or malformed server data", () => {
  expect(workspaceModuleAvailability.safeParse(null).success).toBe(false);
  expect(workspaceModuleAvailability.safeParse([{ ...base, entitled: null }]).success).toBe(false);
  expect(workspaceModuleAvailability.safeParse([base]).success).toBe(true);
});
