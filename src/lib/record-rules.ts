import { calendarAddDays, calendarDayStart, validCalendarDay } from "@/features/calendar/calendar-time";
import { LEAD_PRIORITIES } from "@/config/site";
import { escapeSearch } from "@/lib/list-params";

/** Shared list conditions: up to three groups of up to four conditions, joined by "all" or "any" at both levels. */
export type RuleTable = "leads" | "contacts" | "companies" | "deals" | "products";
type RuleField = {
  type: "text" | "number" | "date" | "time" | "boolean" | "choice" | "link";
  /** Fields that must also be visible to use this one. */
  needs?: readonly string[];
  options?: readonly string[];
};
const SIZES = ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"] as const;
export const RULE_FIELDS: Record<RuleTable, Record<string, RuleField>> = {
  leads: {
    company_name: { type: "text" },
    job_title: { type: "text" },
    email: { type: "text" },
    phone: { type: "text" },
    city: { type: "text" },
    country: { type: "text" },
    priority: { type: "choice", options: LEAD_PRIORITIES },
    score: { type: "number" },
    estimated_value: { type: "number", needs: ["currency"] },
    next_follow_up_at: { type: "time" },
    created_at: { type: "time" },
    owner_id: { type: "link" },
    source_id: { type: "link" },
  },
  contacts: {
    job_title: { type: "text" },
    department: { type: "text" },
    email: { type: "text" },
    phone: { type: "text" },
    preferred_channel: { type: "choice", options: ["email", "phone", "whatsapp", "none"] },
    do_not_contact: { type: "boolean" },
    created_at: { type: "time" },
    owner_id: { type: "link" },
    company_id: { type: "link" },
  },
  companies: {
    industry: { type: "text" },
    segment: { type: "text" },
    website: { type: "text" },
    email: { type: "text" },
    phone: { type: "text" },
    size_range: { type: "choice", options: SIZES },
    annual_revenue: { type: "number" },
    created_at: { type: "time" },
    owner_id: { type: "link" },
  },
  deals: {
    name: { type: "text" },
    status: { type: "choice", options: ["open", "won", "lost"] },
    value: { type: "number", needs: ["currency"] },
    probability: { type: "number" },
    expected_close_date: { type: "date" },
    created_at: { type: "time" },
    owner_id: { type: "link" },
    contact_id: { type: "link" },
    company_id: { type: "link" },
  },
  products: {
    name: { type: "text" },
    sku: { type: "text" },
    unit_price: { type: "number", needs: ["currency"] },
    tax_rate: { type: "number" },
    item_type: { type: "choice", options: ["product", "service"] },
    status: { type: "choice", options: ["active", "inactive"] },
    created_at: { type: "time" },
    category_id: { type: "link" },
  },
};
export const RULE_OPERATORS = {
  text: ["contains", "empty", "filled"],
  number: ["min", "max", "is", "empty", "filled"],
  date: ["from", "until", "empty", "filled"],
  time: ["from", "until", "empty", "filled"],
  boolean: ["yes", "no"],
  choice: ["is", "is_not", "empty", "filled"],
  link: ["empty", "filled"],
} as const;
export type RuleOperator = (typeof RULE_OPERATORS)[keyof typeof RULE_OPERATORS][number];
export type RuleMode = "all" | "any";
export type RecordRule = { field: string; op: RuleOperator; value: string };
export type RecordRules = { mode: RuleMode; groups: { mode: RuleMode; rules: RecordRule[] }[] };
export const RULE_GROUPS = 3;
export const RULES_PER_GROUP = 4;
export const RULES_KEY = "rules";
const MAX_LENGTH = 2000;
export const emptyRules: RecordRules = { mode: "all", groups: [] };

export const ruleNeedsValue = (op: string) => !["empty", "filled", "yes", "no"].includes(op);
export function availableRuleFields(table: RuleTable, hidden: ReadonlySet<string>) {
  return Object.entries(RULE_FIELDS[table])
    .filter(([key, field]) => ![key, ...(field.needs ?? [])].some((name) => hidden.has(name)))
    .map(([key]) => key);
}

function validRule(table: RuleTable, rule: RecordRule, allowed: readonly string[]) {
  const field = Object.hasOwn(RULE_FIELDS[table], rule.field) ? RULE_FIELDS[table][rule.field] : undefined;
  if (!field || !allowed.includes(rule.field)) return false;
  if (!(RULE_OPERATORS[field.type] as readonly string[]).includes(rule.op)) return false;
  if (!ruleNeedsValue(rule.op)) return rule.value === "";
  switch (field.type) {
    case "text":
      return rule.value.length <= 80 && Boolean(escapeSearch(rule.value).trim());
    case "number":
      return /^-?\d{1,12}(\.\d{1,4})?$/.test(rule.value);
    case "date":
    case "time":
      return validCalendarDay(rule.value);
    case "choice":
      return Boolean(field.options?.includes(rule.value));
    default:
      return false;
  }
}

const isMode = (value: unknown): value is RuleMode => value === "all" || value === "any";

export function parseRules(params: Pick<URLSearchParams, "getAll">, table: RuleTable, hidden: ReadonlySet<string>) {
  const raw = params.getAll(RULES_KEY);
  if (!raw.length) return { ok: true, rules: emptyRules } as const;
  if (raw.length > 1 || !raw[0] || raw[0].length > MAX_LENGTH) return { ok: false } as const;
  try {
    const data = JSON.parse(raw[0]) as { m?: unknown; g?: unknown };
    if (!isMode(data?.m) || !Array.isArray(data.g) || !data.g.length || data.g.length > RULE_GROUPS)
      return { ok: false } as const;
    const allowed = availableRuleFields(table, hidden);
    const groups: RecordRules["groups"] = [];
    for (const group of data.g as { m?: unknown; r?: unknown }[]) {
      if (!isMode(group?.m) || !Array.isArray(group.r) || !group.r.length || group.r.length > RULES_PER_GROUP)
        return { ok: false } as const;
      const rules: RecordRule[] = [];
      for (const item of group.r as unknown[]) {
        if (!Array.isArray(item) || item.length !== 3 || item.some((part) => typeof part !== "string"))
          return { ok: false } as const;
        const rule = { field: item[0], op: item[1], value: item[2] } as RecordRule;
        if (!validRule(table, rule, allowed)) return { ok: false } as const;
        rules.push(rule);
      }
      groups.push({ mode: group.m, rules });
    }
    return { ok: true, rules: { mode: data.m, groups } } as const;
  } catch {
    return { ok: false } as const;
  }
}

export function setRules(current: string, rules: RecordRules | null) {
  const next = new URLSearchParams(current);
  next.delete(RULES_KEY);
  const groups = (rules?.groups ?? []).filter((group) => group.rules.length);
  if (rules && groups.length)
    next.set(
      RULES_KEY,
      JSON.stringify({
        m: rules.mode,
        g: groups.map((group) => ({ m: group.mode, r: group.rules.map((r) => [r.field, r.op, r.value]) })),
      }),
    );
  next.set("page", "1");
  return next.toString();
}

function condition(table: RuleTable, rule: RecordRule, timezone: string): string {
  const type = RULE_FIELDS[table][rule.field]!.type;
  const column = rule.field;
  switch (rule.op) {
    case "empty":
      return type === "text" ? `or(${column}.is.null,${column}.eq."")` : `${column}.is.null`;
    case "filled":
      return type === "text" ? `and(${column}.not.is.null,${column}.neq."")` : `${column}.not.is.null`;
    case "yes":
      return `${column}.is.true`;
    case "no":
      return `${column}.not.is.true`;
    case "contains":
      return `${column}.ilike.%${escapeSearch(rule.value).trim()}%`;
    case "is":
      return `${column}.eq.${rule.value}`;
    case "is_not":
      return `or(${column}.neq.${rule.value},${column}.is.null)`;
    case "min":
      return `${column}.gte.${rule.value}`;
    case "max":
      return `${column}.lte.${rule.value}`;
    case "from":
      return type === "date"
        ? `${column}.gte.${rule.value}`
        : `${column}.gte.${calendarDayStart(rule.value, timezone).toISOString()}`;
    case "until":
      return type === "date"
        ? `${column}.lte.${rule.value}`
        : `${column}.lt.${calendarDayStart(calendarAddDays(rule.value, 1), timezone).toISOString()}`;
  }
}

/** PostgREST expression built only from validated rules; null when there is nothing to add. */
export function rulesExpression(table: RuleTable, rules: RecordRules, timezone: string) {
  if (!rules.groups.length) return null;
  const join = (mode: RuleMode, parts: string[]) => `${mode === "any" ? "or" : "and"}(${parts.join(",")})`;
  return join(
    rules.mode,
    rules.groups.map((group) =>
      join(
        group.mode,
        group.rules.map((rule) => condition(table, rule, timezone)),
      ),
    ),
  );
}

export const UNIT_KEY = "unit";
export const UNIT_MEMBER_LIMIT = 150;
export function parseUnit(params: Pick<URLSearchParams, "getAll">) {
  const raw = params.getAll(UNIT_KEY);
  if (!raw.length) return { ok: true, unit: null } as const;
  const match =
    raw.length === 1 ? /^(team|department|branch):([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(raw[0]!) : null;
  return match ? ({ ok: true, unit: { kind: match[1]!, id: match[2]! } } as const) : ({ ok: false } as const);
}

/** One-click conditions for the most common questions on each list. Dates are filled in when clicked. */
export const QUICK_RULES: Record<RuleTable, { key: string; rules: (today: string) => RecordRule[] }[]> = (() => {
  const recent = { key: "recent", rules: (today: string) => [rule("created_at", "from", calendarAddDays(today, -6))] };
  const unowned = { key: "unowned", rules: () => [rule("owner_id", "empty")] };
  const noEmail = { key: "noEmail", rules: () => [rule("email", "empty")] };
  function rule(field: string, op: RuleOperator, value = ""): RecordRule {
    return { field, op, value };
  }
  return {
    leads: [
      recent,
      unowned,
      {
        key: "overdue",
        rules: (today) => [rule("next_follow_up_at", "until", calendarAddDays(today, -1))],
      },
      { key: "noFollowUp", rules: () => [rule("next_follow_up_at", "empty")] },
    ],
    contacts: [recent, unowned, noEmail, { key: "noCompany", rules: () => [rule("company_id", "empty")] }],
    companies: [recent, unowned, { key: "noIndustry", rules: () => [rule("industry", "empty")] }],
    deals: [
      recent,
      {
        key: "closingSoon",
        rules: (today) => [
          rule("status", "is", "open"),
          rule("expected_close_date", "from", today),
          rule("expected_close_date", "until", calendarAddDays(today, 30)),
        ],
      },
      {
        key: "pastClose",
        rules: (today) => [
          rule("status", "is", "open"),
          rule("expected_close_date", "until", calendarAddDays(today, -1)),
        ],
      },
      { key: "noCloseDate", rules: () => [rule("expected_close_date", "empty")] },
    ],
    products: [
      { key: "noPrice", rules: () => [rule("unit_price", "max", "0")] },
      { key: "noCategory", rules: () => [rule("category_id", "empty")] },
      { key: "noSku", rules: () => [rule("sku", "empty")] },
    ],
  };
})();
