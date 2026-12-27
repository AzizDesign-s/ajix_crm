import type { AutomationValue } from "./builder";

type Template = Pick<AutomationValue, "trigger_event" | "conditions" | "actions">;
/** Starting points only: each opens in the builder, switched off, for the user to review and save. */
export const automationTemplates = {
  leadFollowUp: {
    trigger_event: "lead.created",
    conditions: [],
    actions: [{ type: "create_task", subject: "", due_in_hours: 24, priority: "medium" }],
  },
  highValueLead: {
    trigger_event: "lead.created",
    conditions: [{ field: "priority", operator: "eq", value: "high" }],
    actions: [{ type: "notify", title: "" }],
  },
  overdueTask: { trigger_event: "task.overdue", conditions: [], actions: [{ type: "notify", title: "" }] },
} satisfies Record<string, Template>;
export type AutomationTemplate = keyof typeof automationTemplates;

export const automationTemplateKey = (value: string | undefined) =>
  value && Object.hasOwn(automationTemplates, value) ? (value as AutomationTemplate) : null;

/** Fills a template with text in the user's language. */
export function automationFromTemplate(key: AutomationTemplate, name: string, text: string): AutomationValue {
  const template: Template = automationTemplates[key];
  return {
    ...template,
    name,
    description: "",
    is_active: false,
    max_runs_per_hour: 200,
    actions: template.actions.map((action) =>
      "subject" in action ? { ...action, subject: text } : "title" in action ? { ...action, title: text } : action,
    ),
  };
}
