import { LEAD_PRIORITIES } from "@/config/site";
import { myDayBounds } from "./my-day";

export function activityCreatedByMe(value: string | undefined, tasks: boolean, creatorVisible: boolean) {
  return tasks && creatorVisible && value === "me";
}

export function activityPriorityFilter(value: string | undefined) {
  return LEAD_PRIORITIES.find((priority) => priority === value);
}

export function activityAudience(requested: string | undefined, scope: string | null, hasTeam: boolean) {
  if (requested === "team" && hasTeam && (scope === "team" || scope === "all")) return "team";
  if (requested === "all" && scope === "all") return "all";
  return "mine";
}

export function activityLens(
  due: string | undefined,
  status: string | undefined,
  timezone: string,
  now = new Date(),
): {
  active: string;
  from?: string;
  before?: string;
  withoutDueDate?: true;
  completedFrom?: string;
  completedBefore?: string;
  statuses: readonly string[];
} {
  const { start, end } = myDayBounds(timezone, now);
  const modes = ["today", "tomorrow", "week", "overdue", "completed", "completed-today", "pending", "no-date"] as const;
  const active = modes.find((mode) => mode === due) ?? "all";
  const pending = ["open", "in_progress"] as const;
  switch (active) {
    case "pending":
      return { active, statuses: pending };
    case "today":
      return { active, from: start, before: end, statuses: pending };
    case "tomorrow":
      return { active, from: end, before: myDayBounds(timezone, now, 2).start, statuses: pending };
    case "no-date":
      return { active, withoutDueDate: true, statuses: pending };
    case "week":
      return { active, from: end, before: myDayBounds(timezone, now, 8).start, statuses: pending };
    case "overdue":
      return { active, before: start, statuses: pending };
    case "completed-today":
      return { active, completedFrom: start, completedBefore: end, statuses: ["completed"] };
    case "completed":
      return { active, statuses: ["completed"] };
    default:
      return {
        active,
        statuses:
          status === "all"
            ? []
            : status && ["open", "in_progress", "completed", "cancelled"].includes(status)
              ? [status]
              : pending,
      };
  }
}

export function verifiedActivityTeam(owners: ReadonlySet<string>, owner: string | null) {
  return owner !== null && owners.has(owner);
}
