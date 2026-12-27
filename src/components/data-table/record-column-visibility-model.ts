export function recordColumnScope(
  entity: "leads" | "contacts" | "companies" | "products" | "deals",
  organizationId: string,
  userId: string,
) {
  return ["ajix-record-columns", "v1", entity, organizationId, userId].map(encodeURIComponent).join(":");
}

export type VisibilityColumn = { key: string; type?: string; required?: boolean };
export function optionalColumnIds(columns: readonly VisibilityColumn[]) {
  return new Set(
    columns
      .filter(
        (column, index) =>
          index > 0 &&
          !column.required &&
          column.type !== "link" &&
          !["actions", "_actions", "_select", "action"].includes(column.key),
      )
      .map((column) => column.key),
  );
}

export function readHiddenColumnIds(raw: string, allowed: ReadonlySet<string>) {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? new Set<string>(value.filter((id): id is string => typeof id === "string" && allowed.has(id)))
      : new Set<string>();
  } catch {
    return new Set<string>();
  }
}

export const recordDensities = ["compact", "comfortable", "spacious"] as const;
type RecordDensity = (typeof recordDensities)[number];
export type RecordColumnLayout = {
  order: string[];
  hidden: string[];
  density: RecordDensity;
  pinnedEnd?: string;
  pinnedStart?: string;
  wrapText?: true;
  stickyHeader?: true;
  frozenName?: true;
  frozenActions?: true;
};

export const defaultRecordLayout: RecordColumnLayout = { order: [], hidden: [], density: "comfortable" };

export function decodeRecordLayout(raw: string, allowed: ReadonlySet<string>): RecordColumnLayout {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return { ...defaultRecordLayout, hidden: [...readHiddenColumnIds(raw, allowed)] };
    if (!parsed || typeof parsed !== "object") return defaultRecordLayout;
    const value = parsed as Record<string, unknown>;
    const checked = (value: unknown) =>
      Array.isArray(value)
        ? [...new Set(value.filter((id): id is string => typeof id === "string" && allowed.has(id)))]
        : [];
    const hidden = checked(value.hidden);
    const pinnedEnd =
      typeof value.pinnedEnd === "string" && allowed.has(value.pinnedEnd) && !hidden.includes(value.pinnedEnd)
        ? value.pinnedEnd
        : undefined;
    const pinnedStart =
      !pinnedEnd &&
      value.frozenName !== true &&
      typeof value.pinnedStart === "string" &&
      allowed.has(value.pinnedStart) &&
      !hidden.includes(value.pinnedStart)
        ? value.pinnedStart
        : undefined;

    return {
      order: checked(value.order),
      hidden,
      ...(pinnedEnd ? { pinnedEnd } : {}),
      ...(pinnedStart ? { pinnedStart } : {}),
      ...(value.wrapText === true ? { wrapText: true } : {}),
      ...(value.stickyHeader === true ? { stickyHeader: true } : {}),
      ...(value.frozenName === true ? { frozenName: true } : {}),
      ...(value.frozenActions === true ? { frozenActions: true } : {}),
      density: recordDensities.find((density) => value.density === density) ?? defaultRecordLayout.density,
    };
  } catch {
    return defaultRecordLayout;
  }
}

export function arrangeRecordColumns<T extends VisibilityColumn>(
  columns: readonly T[],
  allowed: ReadonlySet<string>,
  order: readonly string[],
): T[] {
  const remaining = new Map(columns.filter((c) => allowed.has(c.key)).map((c) => [c.key, c]));
  const reordered: T[] = [];
  for (const key of order) {
    const column = remaining.get(key);
    if (column) {
      reordered.push(column);
      remaining.delete(key);
    }
  }
  reordered.push(...remaining.values());
  let index = 0;
  return columns.map((c) => (allowed.has(c.key) ? reordered[index++]! : c));
}

export function moveRecordColumn(order: readonly string[], key: string, offset: -1 | 1) {
  const index = order.indexOf(key);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= order.length) return [...order];
  const next = [...order];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** Freeze one logical leading or trailing data column without moving any protected columns. */
export function placePinnedRecordColumn<T extends VisibilityColumn>(
  columns: readonly T[],
  allowed: ReadonlySet<string>,
  pinned?: string,
  edge: "start" | "end" = "end",
): T[] {
  if (!pinned || !allowed.has(pinned) || !columns.some((column) => column.key === pinned)) return [...columns];
  const optional = columns.filter((column) => allowed.has(column.key));
  const current = optional.findIndex((column) => column.key === pinned);
  const [column] = optional.splice(current, 1);
  if (!column) return [...columns];
  if (edge === "start") optional.unshift(column);
  else optional.push(column);
  let index = 0;
  return columns.map((entry) => (allowed.has(entry.key) ? optional[index++]! : entry));
}

export function effectiveRecordLayout(
  raw: string,
  allowed: ReadonlySet<string>,
  options?: { account?: unknown; role?: unknown; workspace?: unknown },
) {
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) || (parsed !== null && typeof parsed === "object"))
        return { layout: decodeRecordLayout(raw, allowed), source: "browser" } as const;
    } catch {
      /* Fall back if local storage is corrupt. */
    }
  }
  if (options?.account && typeof options.account === "object")
    return { layout: decodeRecordLayout(JSON.stringify(options.account), allowed), source: "account" } as const;
  if (options?.role && typeof options.role === "object")
    return { layout: decodeRecordLayout(JSON.stringify(options.role), allowed), source: "role" } as const;
  if (options?.workspace && typeof options.workspace === "object")
    return { layout: decodeRecordLayout(JSON.stringify(options.workspace), allowed), source: "workspace" } as const;
  return { layout: defaultRecordLayout, source: "built-in" } as const;
}
