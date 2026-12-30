import type { AutomationValue } from "./builder";

/** What a rule may contain to be switched on. The database applies the same limits and has the last word. */
export const READY_TRIGGERS = ["lead.created", "lead.assigned", "lead.status_changed"] as const;
export const READY_FIELDS = ["priority", "source_key", "score", "owner_id"] as const;
export const READY_ACTIONS = ["create_task", "notify", "update_field", "add_tag"] as const;

export type AutomationProblem = "overdue" | "trigger" | "condition" | "action" | "field" | "repeat" | "hours";

const has = (list: readonly string[], value: unknown) => typeof value === "string" && list.includes(value);

/** The first reason a rule cannot be switched on, or null when nothing in it stands in the way. */
export function automationProblem(
  rule: Pick<AutomationValue, "trigger_event" | "conditions" | "actions">,
): AutomationProblem | null {
  // Reminders for late tasks run from the schedule on the rule's own page, not from this switch.
  if (rule.trigger_event === "task.overdue") return "overdue";
  if (!has(READY_TRIGGERS, rule.trigger_event)) return "trigger";
  if (rule.conditions.some((condition) => !has(READY_FIELDS, condition.field))) return "condition";
  if (rule.actions.some((action) => !has(READY_ACTIONS, action.type))) return "action";
  if (rule.actions.some((action) => action.type === "update_field" && action.field !== "priority")) return "field";
  if (new Set(rule.actions.map((action) => action.type)).size !== rule.actions.length) return "repeat";
  const badHours = (value: unknown) => {
    const hours = Number(value ?? 24);
    return !Number.isInteger(hours) || hours < 1 || hours > 720;
  };
  if (rule.actions.some((action) => action.type === "create_task" && badHours(action.due_in_hours))) return "hours";
  return null;
}
