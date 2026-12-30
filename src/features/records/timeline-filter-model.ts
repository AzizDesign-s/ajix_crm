import { calendarDay, validCalendarDay } from "@/features/calendar/calendar-time";

export const TIMELINE_LOADED_LIMIT = 150;
export const timelineKinds = [
  "activity",
  "comment",
  "note",
  "file",
  "assignment",
  "stage",
  "quote",
  "approval",
  "conversion",
  "automation",
  "change",
  "email",
] as const;
export const timelineEvents = [
  "file.added",
  "file.removed",
  "file.details",
  "assignment.changed",
  "quote.created",
  "quote.sent",
  "quote.responded",
  "approval.requested",
  "approval.decided",
  "conversion.from_lead",
  "automation.run",
] as const;
export type TimelineEvent = (typeof timelineEvents)[number];
export type TimelineKind = (typeof timelineKinds)[number];
export type TimelineEntry = {
  kind: TimelineKind;
  id: string | null;
  at: string;
  subtype: string | null;
  title: string | null;
  body: string | null;
  status: string | null;
  actor_id: string | null;
  changes: Record<string, unknown> | null;
};
const identifier = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const activityTypes = ["task", "call", "meeting", "follow_up", "reminder", "email", "whatsapp"] as const;
type ActivityType = (typeof activityTypes)[number];

export type TimelineCopy = {
  notes: string;
  system: string;
  activityType: (type: ActivityType) => string;
  event?: (event: TimelineEvent) => string;
  owner?: string;
  /** Wording for stored codes. Null when there is none. */
  action?: (verb: string) => string | null;
  field?: (name: string) => string | null;
  value?: (code: string) => string | null;
  time?: (iso: string) => string;
};

/** Bookkeeping columns that change along with a field the reader already sees. */
const silent = new Set(["stage_entered_at", "generation", "updated_at", "updated_by", "last_activity_at"]);
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:/;
export type TimelineDisplayRow = {
  key: string;
  kind: TimelineKind;
  at: string;
  activityType: ActivityType | null;
  title: string;
  actor: string;
  body: string | null;
  status: { value: string; label: string } | null;
  changes: { field: string; from: string; to: string }[];
};

export type TimelineFilter = { kind: TimelineKind | "all"; keyword: string; from: string; to: string };
export const emptyTimelineFilter: TimelineFilter = { kind: "all", keyword: "", from: "", to: "" };

function knownActivityType(value: string | null): ActivityType | null {
  return value && (activityTypes as readonly string[]).includes(value) ? (value as ActivityType) : null;
}

/** Only the exact visible fields are retained for presentation and keyword matching.
 * Email previews, raw audit summaries, identifiers and unrendered values must not affect search.
 */
export function timelineDisplayRows(
  entries: readonly TimelineEntry[],
  names: Record<string, string>,
  copy: TimelineCopy,
): TimelineDisplayRow[] {
  return entries.slice(0, TIMELINE_LOADED_LIMIT).map((entry, index) => {
    const activityType = entry.kind === "activity" ? knownActivityType(entry.subtype) : null;
    let title = entry.title ?? (entry.kind === "note" ? copy.notes : "");
    if (entry.kind === "change") {
      const [, verb] = (entry.subtype ?? "").split(".");
      const action = verb ?? entry.subtype ?? "";
      title = copy.action ? (copy.action(action) ?? copy.action("update") ?? action) : action;
    } else if (entry.kind === "stage") {
      title = [entry.body, entry.title].filter(Boolean).join(" → ");
    }
    const owner = entry.kind === "change" ? entry.changes?.owner_id : null;
    const assigned = Boolean(owner && typeof owner === "object" && "from" in owner && "to" in owner);
    const kind = assigned ? "assignment" : entry.kind;
    const event = assigned
      ? "assignment.changed"
      : entry.kind === "automation"
        ? "automation.run"
        : `${entry.kind}.${entry.subtype ?? ""}`;
    if (copy.event && (timelineEvents as readonly string[]).includes(event))
      title = [copy.event(event as TimelineEvent), assigned ? null : entry.title].filter(Boolean).join(": ");
    if (activityType) title = `${copy.activityType(activityType)}: ${title}`;
    return {
      key: `${entry.kind}-${entry.id ?? index}-${entry.at}`,
      kind,
      at: entry.at,
      activityType,
      title,
      actor: entry.actor_id ? (names[entry.actor_id] ?? "—") : copy.system,
      body: ["note", "activity", "comment"].includes(entry.kind) ? entry.body : null,
      status:
        entry.status && entry.kind !== "change"
          ? { value: entry.status, label: copy.value?.(entry.status) ?? entry.status.replace(/_/g, " ") }
          : null,
      changes:
        entry.kind === "change" && entry.changes
          ? Object.entries(entry.changes)
              .filter(([field]) => !silent.has(field))
              .slice(0, 6)
              .flatMap(([field, value]) => {
                // Some historical audit events contain scalar or null metadata, not a field diff.
                if (!value || typeof value !== "object" || !("from" in value) || !("to" in value)) return [];
                // Identifiers are never shown: only their name, when the reader may know it.
                const show = (part: unknown) => {
                  if (part === null || part === undefined || part === "" || typeof part === "object") return "—";
                  if (typeof part !== "string") return (copy.value?.(String(part)) ?? String(part)).slice(0, 40);
                  if (identifier.test(part)) return names[part] ?? "—";
                  if (copy.time && timestamp.test(part)) return copy.time(part);
                  return (copy.value?.(part) ?? part).slice(0, 40);
                };
                return [
                  {
                    field:
                      field === "owner_id"
                        ? (copy.owner ?? "owner id")
                        : (copy.field?.(field) ?? field.replace(/_/g, " ")),
                    from: show(value.from),
                    to: show(value.to),
                  },
                ];
              })
          : [],
    };
  });
}

export type TimelineFilterResult =
  | { ok: true; rows: TimelineDisplayRow[] }
  | { ok: false; reason: "invalidDate" | "rangeOrder" | "timezoneUnavailable" };

function normalized(value: string, locale: string) {
  return value.normalize("NFKC").toLocaleLowerCase(locale === "ar" ? "ar" : "en");
}
export function filterTimelineRows(
  rows: readonly TimelineDisplayRow[],
  filter: TimelineFilter,
  timezone: string,
  locale: string,
): TimelineFilterResult {
  if ((filter.from && !validCalendarDay(filter.from)) || (filter.to && !validCalendarDay(filter.to)))
    return { ok: false, reason: "invalidDate" };
  if (filter.from && filter.to && filter.from > filter.to) return { ok: false, reason: "rangeOrder" };
  const keyword = normalized(filter.keyword.trim().slice(0, 120), locale);
  try {
    // Validate zone even if no rows match the selected kind.
    if (filter.from || filter.to) calendarDay(new Date(0), timezone);
    return {
      ok: true,
      rows: rows.filter((row) => {
        if (filter.kind !== "all" && row.kind !== filter.kind) return false;
        if (filter.from || filter.to) {
          const at = new Date(row.at);
          if (!Number.isFinite(at.getTime())) return false;
          const day = calendarDay(at, timezone);
          if ((filter.from && day < filter.from) || (filter.to && day > filter.to)) return false;
        }
        if (!keyword) return true;
        const values = [
          row.title,
          row.actor,
          row.body ?? "",
          row.status?.label ?? "",
          ...row.changes.flatMap((change) => [change.field, change.from, change.to]),
        ];
        return values.some((value) => normalized(value, locale).includes(keyword));
      }),
    };
  } catch {
    return { ok: false, reason: "timezoneUnavailable" };
  }
}
