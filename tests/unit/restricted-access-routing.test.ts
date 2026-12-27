import { expect, it, vi } from "vitest";
import { homeDestination, noWorkspacePath, safeAuthNext, signInDestination } from "@/features/auth/access-routing";
import type { AccessSummary } from "@/lib/auth/session";

const none = { aal: "aal1", platform: null, organizations: [] } satisfies Pick<
  AccessSummary,
  "aal" | "platform" | "organizations"
>;
const verified = { ...none, aal: "aal2" } as const;
const platform = { role_key: "staff", role_name: "Staff", status: "active", mfa_required: true, permissions: [] };
const full = {
  id: "id",
  name: "Full workspace",
  slug: "full",
  status: "active",
  role_name: "Owner",
  membership_status: "active",
  access_level: "write",
} as const;
const result = {
  data: [
    {
      organization_id: "00000000-0000-4000-8000-000000000001",
      name: "Synthetic workspace",
      license_key: "billing",
      subscription_id: "00000000-0000-4000-8000-000000000002",
      can_update_tasks: false,
    },
  ],
  error: null,
};
const denied = "/unauthorized?reason=no_workspace";

it("preserves Full priority, platform MFA and verified deep links without restricted discovery", async () => {
  const discover = vi.fn().mockResolvedValue(result);
  expect(await homeDestination({ ...verified, organizations: [full], platform }, discover)).toBe("/app");
  expect(await signInDestination({ ...verified, organizations: [full], platform }, null, undefined, discover)).toBe(
    "/app/landing",
  );
  expect(await signInDestination({ ...verified, platform }, null, undefined, discover)).toBe("/admin");
  expect(await signInDestination({ ...none, platform }, null, undefined, discover)).toBe("/mfa?next=%2Fadmin");
  expect(await signInDestination(verified, null, "/ar/app/deals?state=open", discover)).toBe("/app/deals?state=open");
  expect(
    await signInDestination(
      none,
      { currentLevel: "aal1", nextLevel: "aal2" },
      "/ar/restricted?workspace=known",
      discover,
    ),
  ).toBe("/mfa?next=%2Frestricted%3Fworkspace%3Dknown");
  expect(discover).not.toHaveBeenCalled();
});

it("resolves fallback after verified MFA and never auto-enrolls unknown users", async () => {
  const discover = vi.fn().mockResolvedValue(result);
  expect(await signInDestination(none, { currentLevel: "aal1", nextLevel: "aal2" }, undefined, discover)).toBe(
    "/mfa?next=%2F",
  );
  expect(await signInDestination(none, { currentLevel: "aal1", nextLevel: "aal1" }, undefined, discover)).toBe(denied);
  expect(await homeDestination(none, discover)).toBe(denied);
  expect(discover).not.toHaveBeenCalled();
  expect(await homeDestination(verified, discover)).toBe("/restricted");
  expect(await signInDestination(verified, null, undefined, discover)).toBe("/restricted");
  expect(await homeDestination({ ...verified, platform: { ...platform, status: "inactive" } }, discover)).toBe(
    "/restricted",
  );
  expect(discover).toHaveBeenCalledTimes(3);
});

it("fails closed on missing grants, malformed results or a database failure", async () => {
  expect(await homeDestination(verified, async () => ({ data: [], error: null }))).toBe(denied);
  expect(await homeDestination(verified, async () => ({ data: [{ license_key: "full" }], error: null }))).toBe(denied);
  expect(await homeDestination(verified, async () => ({ ...result, error: { code: "denied" } }))).toBe(denied);
  expect(
    await homeDestination(verified, async () => {
      throw new Error("Service unavailable");
    }),
  ).toBe(denied);
  const discover = vi.fn().mockResolvedValue(result);
  expect(await signInDestination(null, { currentLevel: "aal2", nextLevel: "aal2" }, undefined, discover)).toBe(denied);
  expect(discover).not.toHaveBeenCalled();
});

it("normalizes supported locales and rejects nonlocal or ambiguous destinations", () => {
  expect(safeAuthNext("/en/admin?scope=mine")).toBe("/admin?scope=mine");
  expect(safeAuthNext("/ar")).toBe("/");
  for (const next of [
    "https://example.test",
    "//example.test",
    "/ar//example.test",
    "/\\example.test",
    "/\texample.test",
  ]) {
    expect(safeAuthNext(next)).toBeUndefined();
  }
});

it("tells a deactivated member the real reason unless another workspace is open", async () => {
  const discover = vi.fn().mockResolvedValue({ data: [], error: null });
  const left = { ...full, id: "left", membership_status: "deactivated", access_level: "none" } as const;
  const told = "/suspended?reason=membership_deactivated";
  expect(noWorkspacePath([])).toBe(denied);
  expect(noWorkspacePath([left])).toBe(told);
  expect(await homeDestination({ ...none, organizations: [left] }, discover)).toBe(told);
  expect(await homeDestination({ ...verified, organizations: [left] }, discover)).toBe(told);
  expect(await homeDestination({ ...none, organizations: [left, full] }, discover)).toBe("/app");
});
