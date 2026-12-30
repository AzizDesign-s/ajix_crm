import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Timeline, TimelineView } from "@/features/records/record-timeline";
import {
  emptyTimelineFilter,
  filterTimelineRows,
  timelineDisplayRows,
  TIMELINE_LOADED_LIMIT,
  type TimelineEntry,
  type TimelineFilter,
} from "@/features/records/timeline-filter-model";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (namespace: string) =>
    Object.assign(
      (key: string, values?: Record<string, number | string>) => {
        if (namespace === "timelineFilter" && key === "showing")
          return `Showing ${values?.shown} of ${values?.loaded} loaded entries`;
        if (namespace === "timelineFilter" && key === "loadedOnly")
          return `Loaded only (limit ${values?.limit}) in ${values?.timezone}`;
        const labels: Record<string, string> = {
          timeline: "Timeline",
          notes: "Notes",
          system: "System",
          task: "Task",
          type: "Event type",
          keyword: "Search visible text",
          from: "From",
          to: "To",
          reset: "Reset timeline filters",
          noMatches: "No loaded matches",
          noLoaded: "No timeline entries loaded",
          filterInvalid: "Invalid date range",
          rangeOrder: "Start must not be after end",
          loadedTimeline: "Loaded record timeline",
        };
        return labels[key] ?? key;
      },
      { has: () => false },
    ),
}));

const copy = { notes: "Notes", system: "System", activityType: (type: string) => (type === "task" ? "Task" : type) };
const base: TimelineEntry = {
  kind: "note",
  id: "not-visible-id",
  at: "2026-12-23T19:59:00Z",
  subtype: null,
  title: null,
  body: "Visible note body مرحبا",
  status: null,
  actor_id: "private-actor-id",
  changes: null,
};
const names = { "private-actor-id": "QA Author" };
const email: TimelineEntry = {
  ...base,
  kind: "email",
  id: "email-id",
  at: "2026-12-23T20:00:00Z",
  body: "private email preview token",
  title: "Customer update",
  status: "sent",
};
const change: TimelineEntry = {
  ...base,
  kind: "change",
  id: null,
  at: "2026-12-23T19:40:00Z",
  title: "private audit summary token",
  subtype: "leads.update",
  body: "private audit body token",
  status: "hidden_status",
  changes: {
    owner_id: { from: "A".repeat(40) + "suffix_hidden", to: "Visible value" },
    score: { from: 1, to: 2 },
    status: { from: "old", to: "new" },
    priority: { from: "low", to: "high" },
    a: { from: 1, to: 2 },
    b: { from: 3, to: 4 },
    ignored_field: { from: "hidden seventh change", to: "secret beyond limit" },
  },
};
const activity: TimelineEntry = {
  ...base,
  kind: "activity",
  id: "activity-id",
  subtype: "task",
  title: "Follow up",
  body: "Actual visible activity",
  status: "in_progress",
};

function match(entries: TimelineEntry[], patch: Partial<TimelineFilter>, timezone = "Asia/Dubai", locale = "en") {
  return filterTimelineRows(
    timelineDisplayRows(entries, names, copy),
    { ...emptyTimelineFilter, ...patch },
    timezone,
    locale,
  );
}
function matchedCount(result: ReturnType<typeof match>) {
  return result.ok ? result.rows.length : -1;
}

it("filters only exactly visible text; hidden metadata, UUIDs, email preview and truncated audit values never match", () => {
  const rows = [email, base, change, activity];
  expect(matchedCount(match(rows, { keyword: "VISIBLE NOTE" }))).toBe(1);
  expect(matchedCount(match(rows, { keyword: "مرحبا" }, "Asia/Dubai", "ar"))).toBe(1);
  expect(matchedCount(match(rows, { keyword: "QA AUTHOR" }))).toBe(4);
  expect(matchedCount(match(rows, { keyword: "Task: Follow up" }))).toBe(1);
  expect(matchedCount(match(rows, { keyword: "Visible value" }))).toBe(1);
  expect(matchedCount(match(rows, { keyword: "in progress" }))).toBe(1);
  for (const hidden of [
    "private email preview token",
    "private audit summary token",
    "private audit body token",
    "private-actor-id",
    "not-visible-id",
    "suffix_hidden",
    "hidden seventh change",
    "hidden_status",
    "ignored field",
  ])
    expect(matchedCount(match(rows, { keyword: hidden })), hidden).toBe(0);
});
it("combines kind, keyword and inclusive workspace local day without sorting the original chronology", () => {
  const r = match([email, base, change, activity], { from: "2026-12-23", to: "2026-12-23" });
  expect(r.ok && r.rows.map((x) => x.kind)).toEqual(["note", "assignment", "activity"]);
  expect(
    matchedCount(
      match([email, base, change, activity], {
        kind: "email",
        from: "2026-12-24",
        to: "2026-12-24",
        keyword: "customer",
      }),
    ),
  ).toBe(1);
  expect(matchedCount(match([email, base], { kind: "note", from: "2026-12-24", to: "2026-12-24" }))).toBe(0);
  const dst = [
    { ...base, at: "2026-03-08T05:00:00Z" },
    { ...base, at: "2026-03-08T04:59:00Z" },
  ];
  expect(matchedCount(match(dst, { from: "2026-03-08", to: "2026-03-08" }, "America/New_York"))).toBe(1);
});
it("rejects invalid or reversed civil dates and invalid workspace zone instead of guessing", () => {
  expect(match([base], { from: "2026-02-30" })).toEqual({ ok: false, reason: "invalidDate" });
  expect(match([base], { from: "2026-12-24", to: "2026-12-23" })).toEqual({ ok: false, reason: "rangeOrder" });
  expect(match([base], { from: "2026-12-23" }, "Not/A_Zone")).toEqual({ ok: false, reason: "timezoneUnavailable" });
});
it("never searches beyond the existing 150 loaded entry cap", () => {
  const entries = Array.from({ length: TIMELINE_LOADED_LIMIT + 1 }, (_, i) => ({
    ...base,
    id: String(i),
    body: i === TIMELINE_LOADED_LIMIT ? "Beyond loaded page" : "Loaded row",
  }));
  expect(timelineDisplayRows(entries, names, copy)).toHaveLength(TIMELINE_LOADED_LIMIT);
  expect(matchedCount(match(entries, { keyword: "Beyond loaded page" }))).toBe(0);
});
it("renders the actual shared Timeline with accessible controls and no hidden payload content", () => {
  const html = renderToStaticMarkup(
    createElement(Timeline, { entries: [email, base, change, activity], names, timezone: "Asia/Dubai" }),
  );
  for (const visible of [
    "Event type",
    "Search visible text",
    "Showing 4 of 4 loaded entries",
    "Loaded only (limit 150) in Asia/Dubai",
    "Visible note body",
    "Customer update",
    "Visible value",
    "QA Author",
    "Reset timeline filters",
  ])
    expect(html).toContain(visible);
  for (const hidden of [
    "private email preview token",
    "private audit summary token",
    "private audit body token",
    "private-actor-id",
    "suffix_hidden",
    "hidden seventh change",
  ])
    expect(html).not.toContain(hidden);
  expect(html).toContain('aria-live="polite"');
  expect(html).toContain('type="date"');
});
it("the same controlled rendered view shows only matching rows, and invalid ranges show a clear error", () => {
  const props = { entries: [email, base, change], names, timezone: "Asia/Dubai", onFilterChange: () => {} };
  const matching = renderToStaticMarkup(
    createElement(TimelineView, {
      ...props,
      filter: { ...emptyTimelineFilter, kind: "note", keyword: "Visible note" },
    }),
  );
  expect(matching).toContain("Showing 1 of 3 loaded entries");
  expect(matching).toContain("Visible note body");
  expect(matching).not.toContain("Customer update");
  expect(matching).not.toContain("Visible value");
  const hidden = renderToStaticMarkup(
    createElement(TimelineView, {
      ...props,
      filter: { ...emptyTimelineFilter, keyword: "private email preview token" },
    }),
  );
  expect(hidden).toContain("Showing 0 of 3 loaded entries");
  expect(hidden).toContain("No loaded matches");
  const invalid = renderToStaticMarkup(
    createElement(TimelineView, { ...props, filter: { ...emptyTimelineFilter, from: "2026-12-24", to: "2026-12-23" } }),
  );
  expect(invalid).toContain("Start must not be after end");
  expect(invalid).not.toContain("Visible note body");
  expect(invalid).toContain('role="alert"');
});

it("retains a valid assignment diff while ignoring null and scalar historical audit metadata", () => {
  const entry: TimelineEntry = {
    ...change,
    changes: {
      legacy_null: null,
      reason: "private scalar marker",
      owner_id: { from: null, to: "Visible assigned owner" },
      malformed: { note: "private object marker" },
    },
  };
  const rows = timelineDisplayRows([entry], names, copy);
  expect(rows[0]?.changes).toEqual([{ field: "owner id", from: "—", to: "Visible assigned owner" }]);
  expect(matchedCount(match([entry], { keyword: "private scalar marker" }))).toBe(0);
  expect(matchedCount(match([entry], { keyword: "Visible assigned owner" }))).toBe(1);
});
