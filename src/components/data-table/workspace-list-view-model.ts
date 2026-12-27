import { LEAD_PRIORITIES } from "@/config/site";
import { parseRules, parseUnit, RULES_KEY, setRules, UNIT_KEY } from "@/lib/record-rules";
import { recordDensities } from "./record-column-visibility-model";
import { GROUP_KEY, groupKey } from "./record-grouping-model";

const definitions = {
  leads: {
    sorts: ["created_at", "full_name", "score", "priority", "next_follow_up_at"],
    filters: { view: ["active", "converted", "archived", "all"], priority: LEAD_PRIORITIES },
    choices: ["status", "source", "owner"],
  },
  deals: {
    sorts: ["created_at", "name", "expected_close_date"],
    filters: { status: ["open", "won", "lost"] },
    choices: ["owner", "pipeline", "stage"],
  },
  contacts: { sorts: ["created_at", "full_name"], filters: {}, choices: ["owner"] },
  companies: {
    sorts: ["created_at", "name", "industry"],
    choices: ["owner"],
    filters: { size: ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"] },
  },
  products: {
    sorts: ["name", "created_at", "sku"],
    choices: ["category"],
    filters: { type: ["product", "service"], status: ["active", "inactive"] },
  },
} as const;

/** Filters that hold a workspace choice, such as a status or an owner. Selected customers are never kept. */
const CHOICE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const validChoice = (entity: string, key: string, value: string) =>
  CHOICE.test(value) || (key === "owner" && (value === "me" || (entity === "leads" && value === "unassigned")));

export type WorkspaceListEntity = keyof typeof definitions;
export type WorkspaceListView = {
  sort: string | null;
  direction: "asc" | "desc" | null;
  filters: Record<string, string>;
  /** List conditions in the same shape the address bar uses. */
  rules?: { m: string; g: { m: string; r: string[][] }[] };
  unit?: string;
  group?: string;
  columns?: SavedColumns;
};
export type SavedColumns = { order: string[]; hidden: string[]; density: (typeof recordDensities)[number] };
export const listViewLimit = 3072;

type Extras = Pick<WorkspaceListView, "rules" | "unit" | "group" | "columns">;

function safeRules(entity: WorkspaceListEntity, raw: string | null | undefined): Extras {
  if (!raw) return {};
  const parsed = parseRules(new URLSearchParams([[RULES_KEY, raw]]), entity, new Set());
  if (!parsed.ok || !parsed.rules.groups.length) return {};
  const canonical = new URLSearchParams(setRules("", parsed.rules)).get(RULES_KEY);
  return canonical ? { rules: JSON.parse(canonical) as WorkspaceListView["rules"] } : {};
}

export function safeSavedColumns(value: unknown): SavedColumns | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const ids = (list: unknown) =>
    Array.isArray(list)
      ? [...new Set(list.filter((id): id is string => typeof id === "string" && /^[a-z_]{1,32}$/.test(id)))].slice(
          0,
          16,
        )
      : [];
  const density = recordDensities.find((item) => item === input.density);
  return density ? { order: ids(input.order), hidden: ids(input.hidden), density } : null;
}

function safeExtras(
  entity: WorkspaceListEntity,
  rules: string | null | undefined,
  unit: unknown,
  group: unknown,
  columns: unknown,
): Extras {
  const checkedUnit = typeof unit === "string" && parseUnit(new URLSearchParams([[UNIT_KEY, unit]])).ok ? unit : null;
  const checkedGroup = groupKey(group);
  const checkedColumns = safeSavedColumns(columns);
  return {
    ...safeRules(entity, rules),
    ...(checkedUnit ? { unit: checkedUnit } : {}),
    ...(checkedGroup ? { group: checkedGroup } : {}),
    ...(checkedColumns ? { columns: checkedColumns } : {}),
  };
}

function safeFilters(entity: WorkspaceListEntity, get: (key: string) => unknown) {
  const filters: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(definitions[entity].filters)) {
    const value = get(key);
    if (typeof value === "string" && (allowed as readonly string[]).includes(value)) filters[key] = value;
  }
  for (const key of definitions[entity].choices) {
    const value = get(key);
    if (typeof value === "string" && validChoice(entity, key, value)) filters[key] = value;
  }
  return filters;
}

function checkedView(
  entity: WorkspaceListEntity,
  sort: unknown,
  direction: unknown,
  filters: WorkspaceListView["filters"],
  extras: Extras = {},
): WorkspaceListView {
  const validSort = typeof sort === "string" && (definitions[entity].sorts as readonly string[]).includes(sort);
  return {
    sort: validSort ? sort : null,
    direction: validSort && (direction === "asc" || direction === "desc") ? direction : null,
    filters,
    ...extras,
  };
}

export function captureWorkspaceListView(
  entity: WorkspaceListEntity,
  current: Pick<URLSearchParams, "get">,
  sort: string | undefined,
  direction: unknown,
  columns?: unknown,
) {
  return checkedView(
    entity,
    sort,
    direction,
    safeFilters(entity, (key) => current.get(key)),
    safeExtras(entity, current.get(RULES_KEY), current.get(UNIT_KEY), current.get(GROUP_KEY), columns),
  );
}

export function readWorkspaceListView(entity: WorkspaceListEntity, raw: string | null): WorkspaceListView | null {
  if (!raw || raw.length > listViewLimit) return null;
  try {
    const view = JSON.parse(raw) as Record<string, unknown> | null;
    if (
      !view ||
      Array.isArray(view) ||
      typeof view !== "object" ||
      !view.filters ||
      typeof view.filters !== "object" ||
      Array.isArray(view.filters)
    )
      return null;
    const filters = view.filters as Record<string, unknown>;
    return checkedView(
      entity,
      view.sort,
      view.direction,
      safeFilters(entity, (key) => filters[key]),
      safeExtras(entity, view.rules ? JSON.stringify(view.rules) : null, view.unit, view.group, view.columns),
    );
  } catch {
    return null;
  }
}

/** Merge into the existing query; never store or overwrite unrelated URL state. */
export function applyWorkspaceListView(entity: WorkspaceListEntity, current: URLSearchParams, view: WorkspaceListView) {
  const next = new URLSearchParams(current);
  const checked = checkedView(
    entity,
    view.sort,
    view.direction,
    safeFilters(entity, (key) => view.filters[key]),
    safeExtras(entity, view.rules ? JSON.stringify(view.rules) : null, view.unit, view.group, null),
  );
  for (const [key, value] of [
    [RULES_KEY, checked.rules ? JSON.stringify(checked.rules) : null],
    [UNIT_KEY, checked.unit],
    [GROUP_KEY, checked.group],
  ] as const) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  for (const key of [...Object.keys(definitions[entity].filters), ...definitions[entity].choices]) {
    const value = checked.filters[key];
    if (value) next.set(key, value);
    else next.delete(key);
  }
  if (checked.sort) next.set("sort", checked.sort);
  else next.delete("sort");
  if (checked.direction) next.set("dir", checked.direction);
  else next.delete("dir");
  next.set("page", "1");
  return next;
}

export function workspaceListViewKey(scope: string) {
  return `ajix-workspace-list-view:v1:${scope}`;
}
