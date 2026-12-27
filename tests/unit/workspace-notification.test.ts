import { describe, expect, it } from "vitest";
import {
  notificationDestination,
  workspaceNotificationCategory,
  workspaceInboxCategories,
  workspaceInboxCategory,
  workspaceInboxCategoryFilters,
} from "@/features/shell/workspace-notification-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = {
  role: { id: "role", key: "member", name: "Member", rank: 1, is_superuser: false },
  modules: ["leads", "activities"],
  accessLevel: "read",
  permissions: { "leads.read": "own", "activities.read": "own" },
} satisfies Pick<WorkspaceContext, "permissions" | "role" | "modules" | "accessLevel">;
describe("workspace notification links", () => {
  it("accepts allowlisted destinations only when the role can open them", () => {
    expect(notificationDestination("/app/activities", ctx)).toEqual({ href: "/app/activities" });
    expect(notificationDestination("/app/settings/subscription", ctx)).toBeNull();
    expect(notificationDestination("/admin/notifications", ctx)).toBeNull();
    expect(notificationDestination("/app/leads/78fb8f23-5964-4128-b07b-d0f13efa286c", ctx)).toMatchObject({
      table: "leads",
    });
    expect(notificationDestination("/app/leads/not-a-record", ctx)).toBeNull();
    const ticket = "/app/support?ticket=78fb8f23-5964-4128-b07b-d0f13efa286c";
    expect(notificationDestination(ticket, ctx)).toEqual({ href: ticket });
    expect(notificationDestination("/app/support?ticket=x", ctx)).toBeNull();
    expect(notificationDestination(ticket + "&next=//evil.example", ctx)).toBeNull();
    const activityPath = "/app/activities/78fb8f23-5964-4128-b07b-d0f13efa286c";
    expect(notificationDestination(activityPath, ctx)).toMatchObject({ table: "activities" });
    expect(notificationDestination(activityPath, { ...ctx, modules: ["leads"] })).toBeNull();
  });
  it("uses stored categories and preserves an honest fallback", () => {
    expect(workspaceNotificationCategory("task.overdue")).toBe("tasks");
    expect(workspaceNotificationCategory("activity.upcoming")).toBe("activities");
    expect(workspaceNotificationCategory("unrecognized")).toBe("other");
  });
});

describe("workspace inbox category filters", () => {
  it("only accepts known category keys and never feeds raw query patterns into PostgREST", () => {
    expect(workspaceInboxCategory("tasks")).toBe("tasks");
    expect(workspaceInboxCategory("all")).toBe("all");
    expect(workspaceInboxCategory("tasks%,(foo)")).toBe("all");
    expect(workspaceInboxCategory(["tasks"])).toBe("all");
    expect(workspaceInboxCategoryFilters("all")).toEqual([]);
    expect(workspaceInboxCategoryFilters("activities")).toEqual([
      { operator: "eq", pattern: "activity.upcoming", exclude: false },
    ]);
    expect(workspaceInboxCategoryFilters("tasks")).toEqual([{ operator: "like", pattern: "task.%", exclude: false }]);
  });

  it("keeps server predicates and display categories aligned, including the Other complement", () => {
    const types = [
      "activity.upcoming",
      "activity.overdue",
      "quotation.needs_approval",
      "task.overdue",
      "support.reply",
      "subscription.renewal",
      "lead.captured",
      "automation.scheduled_overdue_task",
      "security.alert",
      "billing.invoice",
      "unrecognized",
      "Task.overdue",
    ];
    for (const category of workspaceInboxCategories) {
      const predicates = workspaceInboxCategoryFilters(category);
      const selected = types.filter((kind) =>
        predicates.every(({ operator, pattern, exclude }) => {
          const match = operator === "eq" ? kind === pattern : kind.startsWith(pattern.slice(0, -1));
          return exclude ? !match : match;
        }),
      );
      expect(selected).toEqual(
        types.filter((type) => category === "all" || workspaceNotificationCategory(type) === category),
      );
    }
  });
});
