import "server-only";
import { getTranslations } from "next-intl/server";
import { describeGroupedToolbarFilter } from "@/components/data-table/toolbar-active-filters-model";
import { calendarDay } from "@/features/calendar/calendar-time";
import type { Option } from "@/components/ui/select";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  availableRuleFields,
  emptyRules,
  parseRules,
  parseUnit,
  rulesExpression,
  UNIT_KEY,
  UNIT_MEMBER_LIMIT,
  RULES_KEY,
  type RuleTable,
} from "./record-rules";

const ENTITY = {
  leads: "lead",
  contacts: "contact",
  companies: "company",
  deals: "deal",
  products: "product",
} as const;
export function hiddenRecordFields(ctx: WorkspaceContext, table: RuleTable) {
  return new Set(
    ctx.role.is_superuser
      ? []
      : ctx.fieldPermissions
          .filter((item) => item.entity === ENTITY[table] && item.access === "hidden")
          .map((item) => item.field),
  );
}

type Narrowable = {
  or(expression: string): unknown;
  in(column: string, values: string[]): unknown;
  is(column: string, value: null): unknown;
};

/** Reads the shared list conditions once, for lists, exports and "select all matching". */
export async function readRecordRules(
  ctx: WorkspaceContext,
  table: RuleTable,
  params: URLSearchParams,
  hidden: ReadonlySet<string> = hiddenRecordFields(ctx, table),
) {
  const parsed = parseRules(params, table, hidden);
  const unit = parseUnit(params);
  let members: string[] | null = null;
  let unitOk = unit.ok && (!unit.unit || (table !== "products" && !hidden.has("owner_id")));
  if (unitOk && unit.ok && unit.unit) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("workspace_record_unit_members", {
      p_org: ctx.organization.id,
      p_kind: unit.unit.kind,
      p_unit: unit.unit.id,
    });
    members = Array.isArray(data) ? (data as string[]) : [];
    // A longer member list would not fit in one request, so refuse it instead of returning part of the records.
    if (error || members.length > UNIT_MEMBER_LIMIT) unitOk = false;
  }
  const ok = parsed.ok && unitOk;
  const expression = parsed.ok ? rulesExpression(table, parsed.rules, ctx.organization.timezone) : null;
  return {
    ok,
    rulesOk: parsed.ok,
    unitOk,
    rules: parsed.ok ? parsed.rules : emptyRules,
    unit: unit.ok ? unit.unit : null,
    hidden,
    narrow<T>(query: T): T {
      let next = query as Narrowable;
      if (!ok) return next.is("id", null) as T;
      if (expression) next = next.or(expression) as Narrowable;
      if (members) next = (members.length ? next.in("owner_id", members) : next.is("id", null)) as Narrowable;
      return next as T;
    },
  };
}
export type LoadedRecordRules = Awaited<ReturnType<typeof readRecordRules>>;

export function toSearchParams(values: Record<string, string | string[] | undefined>) {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    for (const entry of Array.isArray(value) ? value : value === undefined ? [] : [value]) url.append(key, entry);
  return url;
}

/** Everything the list toolbar needs to show, change and clear these conditions. */
export async function recordRulesToolbar(
  ctx: WorkspaceContext,
  table: RuleTable,
  params: URLSearchParams,
  loaded: LoadedRecordRules,
) {
  const t = await getTranslations("recordRules");
  const units: { kind: "team" | "department" | "branch"; options: Option[] }[] = [];
  if (table !== "products" && !loaded.hidden.has("owner_id")) {
    const supabase = await createClient();
    const org = ctx.organization.id;
    const [teams, departments, branches] = await Promise.all([
      supabase
        .from("teams")
        .select("id,name")
        .eq("organization_id", org)
        .is("archived_at", null)
        .order("name")
        .limit(200),
      supabase
        .from("departments")
        .select("id,name")
        .eq("organization_id", org)
        .is("archived_at", null)
        .order("name")
        .limit(200),
      can(ctx, "team.read")
        ? supabase
            .from("workspace_branches")
            .select("id,name")
            .eq("organization_id", org)
            .is("archived_at", null)
            .order("name")
            .limit(200)
        : null,
    ]);
    for (const [kind, result] of [
      ["team", teams],
      ["department", departments],
      ["branch", branches],
    ] as const)
      if (result?.data?.length)
        units.push({ kind, options: result.data.map((row) => ({ value: `${kind}:${row.id}`, label: row.name })) });
  }
  const count = loaded.rules.groups.reduce((total, group) => total + group.rules.length, 0);
  const unitLabel = loaded.unit
    ? units.flatMap((unit) => unit.options).find((option) => option.value === `${loaded.unit!.kind}:${loaded.unit!.id}`)
        ?.label
    : undefined;
  return {
    filterGroups: [
      describeGroupedToolbarFilter(
        "rules",
        t("title"),
        [RULES_KEY],
        params,
        loaded.rulesOk && count ? t("summary", { count }) : null,
      ),
      describeGroupedToolbarFilter(
        "unit",
        t("unit"),
        [UNIT_KEY],
        params,
        loaded.unitOk && loaded.unit ? (unitLabel ?? null) : null,
      ),
    ],
    panel: {
      table,
      fields: availableRuleFields(table, loaded.hidden),
      units,
      unit: loaded.unit ? `${loaded.unit.kind}:${loaded.unit.id}` : "",
      applied: loaded.rules,
      invalid: !loaded.ok,
      today: calendarDay(new Date(), ctx.organization.timezone),
    },
  };
}
