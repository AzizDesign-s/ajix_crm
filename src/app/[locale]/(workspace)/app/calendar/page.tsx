import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/ui/feedback";
import { Card } from "@/components/ui/card";

import { CalendarView, type CalendarEvent, type CalendarViewMode } from "@/features/calendar/calendar-view";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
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
  const sp = await searchParams;
  const viewRaw = first(sp.view);
  const view: CalendarViewMode = viewRaw === "week" || viewRaw === "day" || viewRaw === "agenda" ? viewRaw : "month";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.organization.timezone }).format(new Date());
  const dateRaw = first(sp.date);
  const anchor = dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : today;
  const who = first(sp.who) === "team" ? "team" : "mine";

  const a = new Date(`${anchor}T00:00:00Z`);
  const from = new Date(a.getTime() - (view === "month" ? 45 : 8) * 86400000);
  const to = new Date(a.getTime() + (view === "month" ? 45 : view === "agenda" ? 30 : 8) * 86400000);
  const supabase = await createClient();
  let query = supabase
    .from("activities")
    .select(
      "id, subject, type, status, start_at, end_at, due_at, all_day, owner_id, lead_id, contact_id, deal_id, company_id",
    )
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .neq("status", "cancelled")
    .or(
      `and(start_at.gte.${from.toISOString()},start_at.lte.${to.toISOString()}),and(due_at.gte.${from.toISOString()},due_at.lte.${to.toISOString()})`,
    )
    .limit(2000);
  if (who === "mine") query = query.eq("owner_id", ctx.userId);
  const [{ data, error }, names, owners] = await Promise.all([
    query,
    memberNameMap(ctx.organization.id),
    memberOptions(ctx.organization.id),
  ]);

  const events: CalendarEvent[] = (data ?? []).map((e) => ({
    id: e.id,
    title: e.subject,
    start: e.start_at ?? e.due_at,
    end: e.end_at,
    type: e.type,
    status: e.status,
    allDay: e.all_day,
    owner: who === "team" && e.owner_id ? (names.get(e.owner_id) ?? null) : null,
    href: e.deal_id
      ? `/app/deals/${e.deal_id}`
      : e.lead_id
        ? `/app/leads/${e.lead_id}`
        : e.contact_id
          ? `/app/contacts/${e.contact_id}`
          : e.company_id
            ? `/app/companies/${e.company_id}`
            : "/app/activities",
  }));

  return (
    <>
      <OptimusCommercialHeader list area="analytics" title={t("title")} />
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
            canCreate={canWrite(ctx, "activities.create")}
          />
        )}
      </Card>
    </>
  );
}
