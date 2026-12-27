import { describe, expect, it } from "vitest";
import { workspaceWelcomeSteps } from "@/features/profile/workspace-welcome-tour-model";
import type { WorkspaceContext } from "@/lib/permissions";
import en from "@/messages/en.json";
import ar from "@/messages/ar.json";

type Access = Parameters<typeof workspaceWelcomeSteps>[0];
const make = (
  permissions: Access["permissions"],
  modules: string[],
  accessLevel: WorkspaceContext["accessLevel"] = "write",
  superuser = false,
): Access => ({
  permissions,
  modules,
  accessLevel,
  role: { id: "role", key: "test", name: "Test", rank: 1, is_superuser: superuser },
});

describe("employee workspace tour routes", () => {
  it("uses only actual modules/routes and caps the list at four steps", () => {
    expect(
      workspaceWelcomeSteps(
        make({ "activities.read": "own", "leads.read": "all", "deals.read": "all" }, ["activities", "leads", "deals"]),
      ),
    ).toEqual([
      { key: "myDay", href: "/app/my-day" },
      { key: "leads", href: "/app/leads" },
      { key: "profile", href: "/app/profile" },
      { key: "help", href: "/app/help" },
    ]);
    expect(
      workspaceWelcomeSteps(
        make({ "activities.read": "own", "leads.read": "all", "deals.read": "own" }, ["deals"], "read"),
      ).map((x) => x.key),
    ).toEqual(["deals", "profile", "help"]);
    expect(
      workspaceWelcomeSteps(
        make({ "activities.create": "own", "quotations.read": "team" }, ["activities", "quotations"]),
      ).map((x) => x.key),
    ).toEqual(["quotations", "profile", "help"]);
  });
  it("does not derive access from admin status or role name when a module is disabled", () => {
    expect(workspaceWelcomeSteps(make({}, [], "write", true)).map((x) => x.key)).toEqual(["profile", "help"]);
    expect(workspaceWelcomeSteps(make({}, ["leads", "activities"], "none", true))).toEqual([]);
  });
});

describe("workspace tour translation coverage", () => {
  it.each([en, ar])("supplies every tour and step label in the runtime namespace", (messages) => {
    const copy = messages.workspaceEmployeeWelcome;
    for (const key of [
      "tourStart",
      "tourTitle",
      "tourDescription",
      "tourPosition",
      "tourBack",
      "tourNext",
      "tourOpen",
      "tourDismiss",
      "tourDashboard",
      "tourDashboardHint",
    ] as const) {
      expect(copy[key].trim()).not.toBe("");
    }
    for (const key of ["myDay", "leads", "deals", "quotations", "profile", "help"] as const) {
      expect(copy.steps[key].label.trim()).not.toBe("");
      expect(copy.steps[key].hint.trim()).not.toBe("");
    }
  });
});
