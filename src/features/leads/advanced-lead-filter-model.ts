import { LEAD_PRIORITIES } from "@/config/site";

export const leadAdvancedKeys = ["leadMatch", "leadStatus", "leadPriority"] as const;
type Input = { getAll(key: string): string[] };
type Rules = { status: readonly string[]; priority: boolean };
export type LeadAdvancedGroup = { mode: "all" | "any"; status: string; priority: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
export const emptyLeadGroup: LeadAdvancedGroup = { mode: "all", status: "", priority: "" };
export function hasLeadAdvancedFilter(params: Input) {
  return leadAdvancedKeys.some((key) => params.getAll(key).length > 0);
}
export function parseLeadAdvancedFilter(params: Input, rules: Rules) {
  const entries = leadAdvancedKeys.map((key) => params.getAll(key));
  if (!entries.some((values) => values.length)) return { ok: true, group: emptyLeadGroup } as const;
  const [match, statuses, priorities] = entries;
  if (entries.some((values) => values.length > 1)) return { ok: false } as const;
  const mode = match?.[0];
  const status = statuses?.[0] ?? "";
  const priority = priorities?.[0] ?? "";
  if ((mode !== "all" && mode !== "any") || (!status && !priority)) return { ok: false } as const;
  if (status && (!uuid.test(status) || !rules.status.includes(status))) return { ok: false } as const;
  if (priority && (!rules.priority || !LEAD_PRIORITIES.some((value) => value === priority)))
    return { ok: false } as const;
  return { ok: true, group: { mode, status, priority } as LeadAdvancedGroup } as const;
}
export function setLeadAdvancedFilter(current: string, group?: LeadAdvancedGroup) {
  const next = new URLSearchParams(current);
  for (const key of leadAdvancedKeys) next.delete(key);
  if (group && (group.status || group.priority)) {
    next.set("leadMatch", group.mode);
    if (group.status) next.set("leadStatus", group.status);
    if (group.priority) next.set("leadPriority", group.priority);
  }
  next.set("page", "1");
  return next.toString();
}
export function leadAdvancedExpression(group: LeadAdvancedGroup, safeSearch: string | null = null) {
  // Arguments come only from the validated group and the existing server search encoder.
  const conditions = [
    uuid.test(group.status) ? "status_id.eq." + group.status : null,
    LEAD_PRIORITIES.some((value) => value === group.priority) ? "priority.eq." + group.priority : null,
  ].filter(Boolean);
  if (!conditions.length) return safeSearch;
  const match = (group.mode === "any" ? "or" : "and") + "(" + conditions.join(",") + ")";
  // Server's top-level OR has one child to preserve the outer conjunction with any existing search.
  return safeSearch ? "and(" + match + ",or(" + safeSearch + "))" : match;
}
