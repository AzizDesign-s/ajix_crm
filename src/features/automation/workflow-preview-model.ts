import { automationActionSchema, automationConditionSchema } from "@/lib/validation/schemas";

const fieldsByEntity = {
  lead: ["source_key", "status_key", "priority", "score", "estimated_value", "owner_id"],
  deal: ["value", "owner_id", "stage_id", "pipeline_id"],
  quotation: ["owner_id", "total"],
  task: ["owner_id", "priority"],
} as const;

/** Fields a condition can use for this kind of record. */
export const automationFields = (trigger: string): readonly string[] =>
  fieldsByEntity[trigger.split(".")[0] as keyof typeof fieldsByEntity] ?? [];

export function previewAutomation({
  trigger,
  conditions,
  actions,
  sample,
  hasOwner,
  members,
  templates,
  tags,
}: {
  trigger: string;
  conditions: unknown[];
  actions: unknown[];
  sample: Record<string, string>;
  hasOwner: boolean;
  members: ReadonlySet<string>;
  templates: ReadonlySet<string>;
  tags: ReadonlySet<string>;
}) {
  type Status = "wouldProceed" | "skipped" | "invalid" | "unsupported" | "checkTarget" | "needsOwner";
  const entity = trigger.split(".")[0];
  const parsed = conditions.map((condition) => automationConditionSchema.safeParse(condition));
  const validTrigger =
    /^(lead\.(created|assigned|status_changed)|deal\.(created|stage_changed)|quotation\.approved|task\.overdue)$/.test(
      trigger,
    );
  const allowed = automationFields(trigger);
  const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const checks = parsed.map((entry) => {
    if (!entry.success || !allowed.includes(entry.data.field)) return "invalid";
    const { field, operator, value } = entry.data;
    const actual = field === "owner_id" && !hasOwner ? undefined : sample[field] || undefined;
    if (operator === "is_empty") return !actual ? "match" : "miss";
    if (operator === "is_not_empty") return actual ? "match" : "miss";
    if (value === undefined || (operator !== "eq" && operator !== "neq" && !numeric.test(value))) return "invalid";
    if (actual === undefined) return "missing";
    if (operator === "neq") return actual !== value ? "match" : "miss";
    if (operator === "eq") return actual === value ? "match" : "miss";
    if (!numeric.test(actual) || !Number.isFinite(Number(actual)) || !Number.isFinite(Number(value))) return "invalid";
    const a = Number(actual),
      b = Number(value);
    return { gt: a > b, gte: a >= b, lt: a < b, lte: a <= b }[operator] ? "match" : "miss";
  });
  const matched = validTrigger && conditions.length <= 10 && checks.every((check) => check === "match");
  return {
    checks,
    matched,
    valid:
      validTrigger &&
      conditions.length <= 10 &&
      actions.length >= 1 &&
      actions.length <= 10 &&
      !checks.includes("invalid"),
    actions: actions.slice(0, 10).map((input): Status => {
      const result = automationActionSchema.safeParse(input);
      if (!result.success) return "invalid";
      if (!matched) return "skipped";
      const action = result.data;
      const leadOrDeal = entity === "deal" || entity === "lead";
      if (action.type === "assign_owner")
        return !leadOrDeal ? "unsupported" : members.has(action.user_id) ? "wouldProceed" : "checkTarget";
      if (action.type === "add_tag")
        return !leadOrDeal ? "unsupported" : tags.has(action.tag_id) ? "wouldProceed" : "checkTarget";
      if (action.type === "send_email")
        return entity === "task" ? "unsupported" : templates.has(action.template_id) ? "checkTarget" : "invalid";
      if (action.type === "notify") return hasOwner ? "wouldProceed" : "needsOwner";
      if (action.type === "update_field") {
        if (entity === "lead" && action.field === "status_key") return "checkTarget";
        if (entity === "lead" && action.field === "priority")
          return ["low", "medium", "high", "urgent"].includes(action.value) ? "wouldProceed" : "invalid";
        if ((entity === "lead" && action.field === "score") || (entity === "deal" && action.field === "probability"))
          return /^\d+$/.test(action.value) && Number(action.value) <= 100 ? "wouldProceed" : "invalid";
        return "unsupported";
      }
      return "wouldProceed";
    }),
  };
}
