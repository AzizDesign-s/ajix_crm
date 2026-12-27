export const dealAdvancedKeys = ["dealMatch", "dealStatus", "dealStage", "dealCloseFrom", "dealCloseTo"] as const;
const keys = dealAdvancedKeys;
type Input = { getAll(key: string): string[] };
export const dealGroupStatuses = ["open", "won", "lost"] as const;
type GroupRules = { status: boolean; stages: readonly string[]; closeDate: boolean };
export type DealFilterGroup = { mode: "all" | "any"; status: string; stage: string; from: string; to: string };
export const emptyDealGroup: DealFilterGroup = { mode: "all", status: "", stage: "", from: "", to: "" };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const onDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const day = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value ? day.getTime() : null;
};
export function validDealCloseRange(from: string, to: string) {
  const first = onDay(from);
  const last = onDay(to);
  return first !== null && last !== null && last >= first && last - first <= 364 * 86400000;
}
export function hasDealFilterGroup(params: Input) {
  return keys.some((key) => params.getAll(key).length > 0);
}
export function parseDealFilterGroup(params: Input, rules: GroupRules) {
  const values = keys.map((key) => params.getAll(key));
  if (!values.some((value) => value.length)) return { ok: true, group: emptyDealGroup } as const;
  if (values.some((value) => value.length > 1)) return { ok: false } as const;
  const [mode, status, stage, from, to] = values.map((value) => value[0] ?? "") as [
    string,
    string,
    string,
    string,
    string,
  ];
  if ((mode !== "all" && mode !== "any") || (!status && !stage && !from && !to)) return { ok: false } as const;
  if (status && (!rules.status || !dealGroupStatuses.some((value) => value === status))) return { ok: false } as const;
  if (stage && (!uuid.test(stage) || !rules.stages.includes(stage))) return { ok: false } as const;
  if ((from || to) && (!rules.closeDate || !validDealCloseRange(from, to))) return { ok: false } as const;
  return { ok: true, group: { mode, status, stage, from, to } as DealFilterGroup } as const;
}
export function setDealFilterGroup(current: string, group?: DealFilterGroup) {
  const next = new URLSearchParams(current);
  for (const key of keys) next.delete(key);
  if (group) {
    for (const [index, value] of [group.mode, group.status, group.stage, group.from, group.to].entries()) {
      const key = keys[index];
      if (key && value) next.set(key, value);
    }
  }
  next.set("page", "1");
  return next.toString();
}
export function dealAdvancedExpression(group: DealFilterGroup, allowedSearch: string | null = null) {
  const conditions = [
    dealGroupStatuses.some((status) => status === group.status) ? "status.eq." + group.status : null,
    uuid.test(group.stage) ? "stage_id.eq." + group.stage : null,
    validDealCloseRange(group.from, group.to)
      ? "and(expected_close_date.gte." + group.from + ",expected_close_date.lte." + group.to + ")"
      : null,
  ].filter(Boolean);
  if (!conditions.length) return allowedSearch;
  const groupQuery = (group.mode === "any" ? "or" : "and") + "(" + conditions.join(",") + ")";
  return allowedSearch ? "and(" + groupQuery + ",or(" + allowedSearch + "))" : groupQuery;
}
