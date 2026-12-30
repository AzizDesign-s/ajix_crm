import { PageHeader } from "@/components/ui/page-header";
import { CalendarAvailability } from "@/features/calendar/calendar-availability";
import { readMeetingInvitations } from "@/features/calendar/meeting-invitations";
import { workspaceAvailabilityPeople } from "@/features/calendar/calendar-availability-action";
import { activityCalendarHref, calendarFilters } from "@/features/calendar/calendar-filters";
import {
  calendarAddDays,
  calendarDay,
  calendarDayStart,
  calendarVisibleDays,
  validCalendarDay,
} from "@/features/calendar/calendar-time";
import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/ui/feedback";
import { Card } from "@/components/ui/card";

import { CalendarView, type CalendarEvent, type CalendarViewMode } from "@/features/calendar/calendar-view";
import { activityOwnerOptions, meetingPeopleOptions, memberNameMap, memberOptions } from "@/features/crm/lookups";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("calendar");
  return { title: t("title") };
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("calendar.read");
  const t = await getTranslations("calendar");
  const errors = await getTranslations("errors");
  const availability = await getTranslations("calendarAvailability");
  const sp = await searchParams;
  const viewRaw = first(sp.view);
  const view: CalendarViewMode = viewRaw === "week" || viewRaw === "day" || viewRaw === "agenda" ? viewRaw : "month";
  const today = calendarDay(new Date(), ctx.organization.timezone);
  const dateRaw = first(sp.date);
  const anchor = dateRaw && validCalendarDay(dateRaw) ? dateRaw : today;
  const who = first(sp.who) === "team" ? "team" : "mine";

  const visible = calendarVisibleDays(anchor, view);
  const from = calendarDayStart(visible[0]!, ctx.organization.timezone).toISOString();
  const to = calendarDayStart(calendarAddDays(visible.at(-1)!, 1), ctx.organization.timezone).toISOString();
  const supabase = await createClient();
  let query = supabase
    .from("activities")
    .select("id, subject, type, status, start_at, end_at, due_at, all_day, owner_id")
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .neq("status", "cancelled")
    .or(
      `and(start_at.gte.${from},start_at.lt.${to}),and(start_at.lt.${from},end_at.gt.${from}),and(start_at.is.null,due_at.gte.${from},due_at.lt.${to})`,
    )
    .order("start_at", { ascending: true })
    .order("due_at", { ascending: true })
    .order("id")
    .limit(2000);
  const [names, owners, assignable, availabilityOwners, people] = await Promise.all([
    memberNameMap(ctx.organization.id),
    memberOptions(ctx.organization.id),
    activityOwnerOptions(ctx),
    workspaceAvailabilityPeople(ctx.organization.id),
    meetingPeopleOptions(ctx),
  ]);
  const availabilityPeople = (availabilityOwners ?? []).flatMap((value) => {
    const label = value === ctx.userId ? availability("me") : names.get(value);
    return label ? [{ value, label }] : [];
  });
  const filters = calendarFilters(
    sp.type,
    sp.owner,
    who,
    owners.map((o) => o.value),
  );
  if (who === "mine") query = query.eq("owner_id", ctx.userId);
  else if (filters?.owner) query = query.eq("owner_id", filters.owner);
  if (filters?.type) query = query.eq("type", filters.type);
  const { data, error } = filters ? await query : { data: [], error: null };
  const invitations =
    who === "mine" && filters && (!filters.type || filters.type === "meeting")
      ? await readMeetingInvitations(ctx, from, to)
      : [];
  const own: CalendarEvent[] = (data ?? []).map((e) => ({
    id: e.id,
    title: e.subject,
    start: e.start_at ?? e.due_at,
    end: e.end_at,
    type: e.type,
    status: e.status,
    allDay: e.all_day,
    owner: who === "team" && e.owner_id ? (names.get(e.owner_id) ?? null) : null,
    href: activityCalendarHref(e.id),
  }));
  const events = [
    ...own,
    ...invitations.map((e): CalendarEvent => ({
      id: e.id,
      title: e.subject,
      start: e.start_at,
      end: e.end_at,
      type: "meeting",
      status: e.status,
      allDay: e.all_day,
      invited: true,
      owner: e.owner_id ? (names.get(e.owner_id) ?? null) : null,
      href: e.can_open ? activityCalendarHref(e.id) : null,
    })),
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          availabilityPeople.length ? (
            <CalendarAvailability
              org={ctx.organization.id}
              people={availabilityPeople}
              today={today}
              timezone={ctx.organization.timezone}
            />
          ) : null
        }
      />
      <Card className="min-w-0 overflow-hidden rounded-2xl">
        {error ? (
          <ErrorState title={errors("errorTitle")} body={errors("errorBody")} />
        ) : (
          <CalendarView
            events={events}
            view={view}
            anchor={anchor}
            timezone={ctx.organization.timezone}
            owners={owners}
            assignable={assignable}
            people={people}
            who={who}
            filters={filters}
            canCreate={canWrite(ctx, "activities.create")}
          />
        )}
      </Card>
    </>
  );
}
