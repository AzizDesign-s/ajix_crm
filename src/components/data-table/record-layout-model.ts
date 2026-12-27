/** Layout is an independent display option, not an authorization or filter. */
export function recordCardView(allowed: boolean, query: URLSearchParams) {
  const layout = query.getAll("layout");
  return allowed && layout.length === 1 && layout[0] === "cards";
}

export function recordLayoutQuery(query: URLSearchParams, cards: boolean) {
  const copy = new URLSearchParams(query.toString());
  if (cards) copy.set("layout", "cards");
  else copy.delete("layout");
  return copy.toString();
}

export type TimelineField = { key: string; label: string };

/** Date columns that can be sorted on the server, so a timeline covers every page in order. */
export function recordTimelineFields(
  columns: readonly { key: string; label: string; type?: string; sortable?: boolean }[],
  extra: readonly TimelineField[] = [],
): TimelineField[] {
  const own = columns.filter(({ type, sortable }) => sortable && ["date", "datetime", "relative"].includes(type ?? ""));
  return [...own, ...extra.filter(({ key }) => !own.some((column) => column.key === key))].map(({ key, label }) => ({
    key,
    label,
  }));
}

/** The date the timeline follows, or null when the list is not ordered by one of its dates. */
export function recordTimelineView(fields: readonly TimelineField[], query: URLSearchParams, sort?: string) {
  const layout = query.getAll("layout");
  if (layout.length !== 1 || layout[0] !== "timeline") return null;
  return fields.find(({ key }) => key === sort) ?? null;
}

export function recordTimelineQuery(query: URLSearchParams, key: string, direction: "asc" | "desc" = "desc") {
  const copy = new URLSearchParams(query.toString());
  copy.set("layout", "timeline");
  copy.set("sort", key);
  copy.set("dir", direction);
  copy.delete("page");
  return copy.toString();
}

/** Splits rows already ordered by date into days in the workspace time zone. */
export function recordTimelineDays<T extends Record<string, unknown>>(rows: readonly T[], key: string, zone: string) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const days: { day: string | null; value: string | null; rows: T[] }[] = [];
  for (const row of rows) {
    const raw = typeof row[key] === "string" ? (row[key] as string) : "";
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const time = raw ? new Date(raw) : null;
    const day = dateOnly ? raw : time && !Number.isNaN(time.getTime()) ? format.format(time) : null;
    const last = days.at(-1);
    if (last && last.day === day) last.rows.push(row);
    else days.push({ day, value: day ? raw : null, rows: [row] });
  }
  return days;
}
