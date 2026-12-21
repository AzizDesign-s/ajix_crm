import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";

import { LinkTabs } from "@/components/ui/page-header";
import { ACTIVITY_STATUSES, ACTIVITY_TYPES } from "@/config/site";
import { ActivityList, type ActivityRow } from "@/features/activities/components";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { canActOnRecord, canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("activities");
  return { title: t("title") };
}

export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("activities.read");
  const t = await getTranslations("activities");
  const tt = await getTranslations("activities.types");
  const ts = await getTranslations("activities.statuses");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const sp = await searchParams;
  const list = parseListParams(sp, {
    sortable: ["due_at"],
    defaultSort: "due_at",
    defaultDirection: "asc",
    filters: ["who", "status", "type", "due", "owner"],
  });
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  let query = supabase
    .from("activities")
    .select(
      "id, type, subject, status, priority, due_at, start_at, owner_id, lead_id, contact_id, deal_id, company_id, quotation_id, leads(full_name), contacts(full_name), deals(name), companies(name)",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  const who = list.filters.who ?? (scopeOf(ctx, "activities.read") === "own" ? "mine" : "mine");
  if (who === "mine") query = query.eq("owner_id", ctx.userId);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner);
  const status = list.filters.status ?? (list.filters.due === "overdue" ? "pending" : "pending");
  if (status === "pending") query = query.in("status", ["open", "in_progress"]);
  else if (status !== "all") query = query.eq("status", status);
  if (list.filters.type) query = query.eq("type", list.filters.type);
  const now = new Date();
  if (list.filters.due === "overdue") query = query.lt("due_at", now.toISOString());
  if (list.filters.due === "today") {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    query = query.lte("due_at", end.toISOString());
  }
  if (list.filters.due === "week") query = query.lte("due_at", new Date(now.getTime() + 7 * 86400000).toISOString());
  if (list.q) query = query.ilike("subject", `%${escapeSearch(list.q)}%`);
  const [{ data, count }, names, owners] = await Promise.all([
    query
      .order("due_at", { ascending: true, nullsFirst: false })
      .order("start_at", { ascending: true })
      .range(list.from, list.to),
    memberNameMap(orgId),
    memberOptions(orgId),
  ]);

  const rows: ActivityRow[] = (data ?? []).map((a) => {
    const rel = (k: string) => a[k as keyof typeof a] as unknown as { full_name?: string; name?: string } | null;
    const related = a.deal_id
      ? { href: `/app/deals/${a.deal_id}`, label: rel("deals")?.name ?? tn("deals") }
      : a.lead_id
        ? { href: `/app/leads/${a.lead_id}`, label: rel("leads")?.full_name ?? tn("leads") }
        : a.contact_id
          ? { href: `/app/contacts/${a.contact_id}`, label: rel("contacts")?.full_name ?? tn("contacts") }
          : a.company_id
            ? { href: `/app/companies/${a.company_id}`, label: rel("companies")?.name ?? tn("companies") }
            : a.quotation_id
              ? { href: `/app/quotations/${a.quotation_id}`, label: tn("quotations") }
              : null;
    return {
      id: a.id,
      type: a.type,
      subject: a.subject,
      status: a.status,
      priority: a.priority,
      due_at: a.due_at,
      start_at: a.start_at,
      owner_name: a.owner_id ? (names.get(a.owner_id) ?? null) : null,
      related,
      can_edit: canWrite(ctx, "activities.update") && canActOnRecord(ctx, "activities.update", a.owner_id, true),
    };
  });

  const dueTabs = [
    { key: "all", label: tc("all") },
    { key: "overdue", label: t("overdue") },
    { key: "today", label: tc("today") },
    { key: "week", label: tc("last7") },
  ];

  return (
    <>
      <OptimusCommercialHeader list area="audit" title={t("title")} />
      <LinkTabs
        active={list.filters.due ?? "all"}
        tabs={dueTabs.map((d) => ({
          key: d.key,
          label: d.label,
          href: `/app/activities${buildQueryString(sp, { due: d.key === "all" ? null : d.key, page: null })}`,
        }))}
      />
      <div className="grid min-w-0 gap-3">
        <AdminListToolbar
          resultCount={count ?? undefined}
          filters={[
            {
              key: "who",
              label: t("mine"),
              options: [
                { value: "mine", label: t("mine") },
                { value: "all", label: t("everyone") },
              ],
            },
            {
              key: "status",
              label: tc("status"),
              options: [
                { value: "all", label: tc("all") },
                ...ACTIVITY_STATUSES.map((s) => ({ value: s, label: ts(s) })),
              ],
            },
            { key: "type", label: tc("type"), options: ACTIVITY_TYPES.map((v) => ({ value: v, label: tt(v) })) },
            { key: "owner", label: tc("owner"), options: owners },
          ]}
        />
        <ActivityList
          rows={rows}
          owners={owners}
          timezone={ctx.organization.timezone}
          canCreate={canWrite(ctx, "activities.create")}
        />
        {(count ?? 0) > 0 ? <AdminListPagination page={list.page} pageSize={list.pageSize} total={count ?? 0} /> : null}
      </div>
    </>
  );
}
