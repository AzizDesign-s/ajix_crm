import { expect, it } from "vitest";
import { relatedActivityStatusAccess } from "@/features/activities/related-activity-status-model";
import type { WorkspaceContext } from "@/lib/permissions";
const base = {
  accessLevel: "write",
  modules: ["activities"],
  permissions: { "activities.create": "all", "activities.read": "all", "activities.update": "own" },
  fieldPermissions: [],
  role: { is_superuser: false },
  userId: "me",
} as unknown as WorkspaceContext;
it("separates create permission from status update and honors active record scope", () => {
  expect(relatedActivityStatusAccess(base, "me", new Set())).toBe(true);
  expect(relatedActivityStatusAccess(base, "other", new Set(["other"]))).toBe(false);
  expect(relatedActivityStatusAccess({ ...base, permissions: { "activities.create": "all" } }, "me", new Set())).toBe(
    false,
  );
  const team = { ...base, permissions: { "activities.update": "team" as const } };
  expect(relatedActivityStatusAccess(team, "other", new Set(["other"]))).toBe(true);
  expect(relatedActivityStatusAccess(team, "foreign", new Set(["other"]))).toBe(false);
  expect(relatedActivityStatusAccess(team, null, new Set(["other"]))).toBe(false);
});
it("denies read-only workspace, hidden/read-only status field or disabled activities module", () => {
  expect(relatedActivityStatusAccess({ ...base, accessLevel: "read" }, "me", new Set())).toBe(false);
  for (const access of ["hidden", "read"] as const)
    expect(
      relatedActivityStatusAccess(
        { ...base, fieldPermissions: [{ entity: "activity", field: "status", access }] },
        "me",
        new Set(),
      ),
    ).toBe(false);
  expect(relatedActivityStatusAccess({ ...base, modules: [] }, "me", new Set())).toBe(false);
});
