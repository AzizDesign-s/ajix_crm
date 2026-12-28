"use client";
import { useFormatLocale } from "@/components/format-locale";
import {
  ArrowRightLeft,
  BadgeCheck,
  CalendarCheck,
  FileText,
  Paperclip,
  UserCheck,
  UserPlus,
  Zap,
  History,
  Mail,
  MessageCircle,
  MessageSquare,
  Phone,
  StickyNote,
  Users,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { RelativeTime } from "@/components/shared/relative-time";
import { formatDateTime } from "@/lib/utils";
import {
  emptyTimelineFilter,
  filterTimelineRows,
  timelineDisplayRows,
  timelineKinds,
  TIMELINE_LOADED_LIMIT,
  type TimelineEntry,
  type TimelineFilter,
} from "./timeline-filter-model";

const KIND_ICON = {
  activity: CalendarCheck,
  comment: MessageSquare,
  note: StickyNote,
  stage: ArrowRightLeft,
  change: History,
  email: Mail,
  file: Paperclip,
  assignment: UserCheck,
  quote: FileText,
  approval: BadgeCheck,
  conversion: UserPlus,
  automation: Zap,
} as const;
const ACTIVITY_ICON = { call: Phone, meeting: Users, whatsapp: MessageCircle, email: Mail } as const;

type TimelineProps = { entries: TimelineEntry[]; names: Record<string, string>; timezone: string };

export function Timeline(props: TimelineProps) {
  const [filter, setFilter] = useState<TimelineFilter>(emptyTimelineFilter);
  return <TimelineView {...props} filter={filter} onFilterChange={setFilter} />;
}

/** Controlled view uses the same projection/filtering regardless of how it is rendered. */
export function TimelineView({
  entries,
  names,
  timezone,
  filter,
  onFilterChange,
}: TimelineProps & { filter: TimelineFilter; onFilterChange: (filter: TimelineFilter) => void }) {
  const t = useTranslations("common");
  const ta = useTranslations("activities.types");
  const tf = useTranslations("timelineFilter");
  const locale = useLocale();
  const formatLocale = useFormatLocale();

  const word = (group: "action" | "field" | "value", code: string) => {
    const key = `${group}.${code}` as "value.open";
    return /^\w+$/.test(code) && tf.has(key) ? tf(key) : null;
  };
  const rows = timelineDisplayRows(entries, names, {
    notes: t("notes"),
    system: t("system"),
    activityType: (type) => ta(type),
    event: (event) => tf(`event.${event}`),
    owner: t("owner"),
    action: (verb) => word("action", verb),
    field: (name) => word("field", name),
    value: (code) => word("value", code),
    time: (iso) => formatDateTime(iso, formatLocale, timezone),
  });
  const result = filterTimelineRows(rows, filter, timezone, locale);
  const active = filter.kind !== "all" || Boolean(filter.keyword || filter.from || filter.to);
  // Decided once: following `active` would shut the panel while someone is still using it.
  const [startOpen] = useState(active);
  const update = <K extends keyof TimelineFilter>(key: K, value: TimelineFilter[K]) =>
    onFilterChange({ ...filter, [key]: value });
  return (
    <section className="space-y-4" aria-label={t("timeline")}>
      <Disclosure label={tf("open")} defaultOpen={startOpen}>
        <div className="space-y-3 rounded-lg border border-border p-3">
          <p className="text-xs text-muted">{tf("loadedOnly", { limit: TIMELINE_LOADED_LIMIT, timezone })}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label={tf("type")}>
              <Select
                value={filter.kind}
                options={[
                  { value: "all", label: tf("all") },
                  ...timelineKinds.map((kind) => ({ value: kind, label: tf(`kind.${kind}`) })),
                ]}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "all" || timelineKinds.some((k) => k === value))
                    update("kind", value as TimelineFilter["kind"]);
                }}
              />
            </FormField>
            <FormField label={tf("keyword")}>
              <Input
                type="search"
                value={filter.keyword}
                placeholder={tf("keywordHint")}
                maxLength={120}
                onChange={(e) => update("keyword", e.target.value)}
              />
            </FormField>
            <FormField label={t("from")}>
              <DateInput value={filter.from} onChange={(e) => update("from", e.target.value)} />
            </FormField>
            <FormField label={t("to")}>
              <DateInput value={filter.to} onChange={(e) => update("to", e.target.value)} />
            </FormField>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted" aria-live="polite" aria-atomic="true">
              {result.ok ? tf("showing", { shown: result.rows.length, loaded: rows.length }) : tf("filterInvalid")}
            </p>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => onFilterChange(emptyTimelineFilter)}
              disabled={!active}
            >
              {tf("reset")}
            </Button>
          </div>
          {!result.ok ? (
            <p role="alert" className="text-sm text-danger">
              {tf(result.reason)}
            </p>
          ) : null}
        </div>
      </Disclosure>
      {result.ok && result.rows.length === 0 ? (
        <EmptyState title={active ? tf("noMatches") : tf("noLoaded")} icon={<History />} />
      ) : null}
      {result.ok && result.rows.length > 0 ? (
        <ol
          className="relative space-y-5 ps-6 before:absolute before:inset-y-1 before:start-2 before:w-px before:bg-border"
          aria-label={tf("loadedTimeline")}
        >
          {result.rows.map((row) => {
            const Icon =
              row.kind === "activity" && row.activityType && row.activityType in ACTIVITY_ICON
                ? ACTIVITY_ICON[row.activityType as keyof typeof ACTIVITY_ICON]
                : KIND_ICON[row.kind];
            return (
              <li key={row.key} className="relative">
                <span className="absolute -start-6 top-0.5 flex size-4 items-center justify-center rounded-full bg-surface ring-2 ring-border">
                  <Icon className="size-2.5 text-muted" aria-hidden />
                </span>
                <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{row.title}</span>
                  {row.status ? <StatusBadge status={row.status.value} label={row.status.label} /> : null}
                </div>
                <p className="text-xs text-muted">
                  {row.actor} ·{" "}
                  <RelativeTime value={row.at} locale={locale} title={formatDateTime(row.at, formatLocale, timezone)} />
                </p>
                {(row.kind === "note" || row.kind === "comment") && row.body ? (
                  <p className="mt-1.5 rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap">{row.body}</p>
                ) : null}
                {row.kind === "activity" && row.body ? <p className="mt-1 text-sm text-muted">{row.body}</p> : null}
                {row.changes.length ? (
                  <ul className="mt-1 space-y-0.5 text-xs text-muted">
                    {row.changes.map((change, index) => (
                      <li key={`${change.field}-${index}`}>
                        <span className="font-medium text-foreground/80">{change.field}:</span> {change.from} →{" "}
                        {change.to}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
