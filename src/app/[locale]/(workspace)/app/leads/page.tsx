import { ErrorState } from "@/components/ui/feedback";
import { optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import {
  OptimusCommercialHeader as PageHeader,
  OptimusCommercialScreen,
} from "@/features/platform/optimus-commercial-ui";
import { Copy, KanbanSquare, Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LinkTabs } from "@/components/ui/page-header";
import { LEAD_PRIORITIES } from "@/config/site";
import { getLeadSources, getLeadStatuses, localizedName, memberNameMap, memberOptions } from "@/features/crm/lookups";
import { LeadListView } from "@/features/leads/list-view";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("leads");
  return { title: t("title") };
}

const SORTABLE = ["created_at", "full_name", "score", "estimated_value", "next_follow_up_at", "priority"] as const;

export default async function LeadsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const ctx = await requirePermission("leads.read");
  const t = await getTranslations("leads");
  const tc = await getTranslations("common");
  const tp = await getTranslations("priority");
  const list = parseListParams(sp, {
    sortable: SORTABLE,
    defaultSort: "created_at",
    filters: ["status", "source", "owner", "priority", "view"],
  });
  const orgId = ctx.organization.id;
  const [statuses, sources, owners, names] = await Promise.all([
    getLeadStatuses(orgId),
    getLeadSources(orgId),
    memberOptions(orgId),
    memberNameMap(orgId),
  ]);

  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select(
      "id, full_name, email, phone, company_name, priority, score, estimated_value, currency, created_at, next_follow_up_at, owner_id, status_id, source_id, converted_at, archived_at",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  const view = list.filters.view ?? "active";
  if (view === "active") query = query.is("archived_at", null).is("converted_at", null);
  else if (view === "converted") query = query.not("converted_at", "is", null);
  else if (view === "archived") query = query.not("archived_at", "is", null);
  if (list.filters.status) query = query.eq("status_id", list.filters.status);
  if (list.filters.source) query = query.eq("source_id", list.filters.source);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.priority) query = query.eq("priority", list.filters.priority);
  if (list.q) {
    const q = escapeSearch(list.q);
    query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,company_name.ilike.%${q}%`);
  }
  const { data, count, error } = await query
    .order(list.sort, { ascending: list.direction === "asc", nullsFirst: false })
    .range(list.from, list.to);

  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const rows = (data ?? []).map((l) => {
    const status = statusById.get(l.status_id);
    return redactFields(ctx, "lead", {
      ...l,
      status_name: status ? localizedName(status, locale) : "—",
      status_color: status?.color ?? "slate",
      source_name: l.source_id ? localizedName(sourceById.get(l.source_id) ?? { name: "—" }, locale) : null,
      owner_name: l.owner_id ? (names.get(l.owner_id) ?? "—") : null,
      contact: [l.email, l.phone].filter(Boolean).join(" · ") || null,
    });
  });

  const columns: ColumnSpec[] = [
    { key: "full_name", label: tc("name"), type: "link", href: "/app/leads", subKey: "company_name", sortable: true },
    { key: "contact", label: tc("email"), hideOnMobile: true },
    { key: "status_name", label: t("status"), type: "badge", toneKey: "status_color" },
    { key: "source_name", label: t("source") },
    {
      key: "priority",
      label: tc("priority"),
      type: "status",
      labels: Object.fromEntries(LEAD_PRIORITIES.map((p) => [p, tp(p)])),
      sortable: true,
    },
    { key: "score", label: t("score"), type: "number", sortable: true, align: "end" },
    { key: "estimated_value", label: t("estimatedValue"), type: "currency", sortable: true, align: "end" },
    { key: "owner_name", label: tc("owner"), type: "user" },
    { key: "next_follow_up_at", label: t("nextFollowUp"), type: "datetime", sortable: true, hideOnMobile: true },
    { key: "created_at", label: tc("createdAt"), type: "relative", sortable: true },
  ];

  const statusOptions = statuses
    .filter((s) => s.category !== "converted" && s.is_active)
    .map((s) => ({ value: s.id, label: localizedName(s, locale) }));
  const bulkActions: BulkAction[] = [
    canWrite(ctx, "leads.assign") && {
      key: "assign",
      label: t("bulkAssign"),
      options: owners,
      optionLabel: tc("assignTo"),
    },
    canWrite(ctx, "leads.update") && {
      key: "status",
      label: t("bulkStatus"),
      options: statusOptions,
      optionLabel: t("status"),
    },
    canWrite(ctx, "leads.update") && {
      key: "priority",
      label: tc("priority"),
      options: LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) })),
    },
    canWrite(ctx, "leads.update") &&
      view !== "archived" && { key: "archive", label: t("bulkArchive"), confirm: tc("areYouSure") },
    canWrite(ctx, "leads.update") && view === "archived" && { key: "unarchive", label: tc("open") },
    canWrite(ctx, "leads.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: tc("cannotUndo"),
    },
  ].filter(Boolean) as BulkAction[];

  const views = [
    { key: "active", label: tc("active") },
    { key: "converted", label: t("converted") },
    { key: "archived", label: t("archived") },
    { key: "all", label: tc("all") },
  ];

  return (
    <OptimusCommercialScreen>
      <PageHeader
        area="organizations"
        list
        title={t("title")}
        actions={
          <>
            <Link href="/app/leads/board" className={buttonClass("outline")}>
              <KanbanSquare />
              {t("board")}
            </Link>
            <Link href="/app/leads/duplicates" className={buttonClass("outline")}>
              <Copy />
              {t("duplicates")}
            </Link>
            {canWrite(ctx, "leads.import") ? (
              <Link href="/app/leads/import" className={buttonClass("outline")}>
                <Upload />
                {tc("import")}
              </Link>
            ) : null}
            {canWrite(ctx, "leads.create") ? (
              <Link href="/app/leads/new" className={optimusCreateButtonClass()}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      <LinkTabs
        active={view}
        tabs={views.map((v) => ({
          key: v.key,
          label: v.label,
          href: `/app/leads${buildQueryString({}, { view: v.key === "active" ? null : v.key })}`,
        }))}
      />
      {error ? (
        <ErrorState title={locale === "ar" ? "تعذر تحميل السجلات" : "Could not load records"} />
      ) : (
        <Card>
          <LeadListView
            rows={rows}
            columns={columns}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulkActions}
            timezone={ctx.organization.timezone}
            exportHref={can(ctx, "leads.export") ? "/api/export/leads" : undefined}
            filters={[
              { key: "status", label: t("status"), options: statusOptions },
              {
                key: "source",
                label: t("source"),
                options: sources.map((s) => ({ value: s.id, label: localizedName(s, locale) })),
              },
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
              {
                key: "priority",
                label: tc("priority"),
                options: LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) })),
              },
            ]}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
            emptyAction={
              canWrite(ctx, "leads.create") ? (
                <Link href="/app/leads/new" className={optimusCreateButtonClass()}>
                  <Plus />
                  {t("new")}
                </Link>
              ) : undefined
            }
          />
        </Card>
      )}
    </OptimusCommercialScreen>
  );
}
