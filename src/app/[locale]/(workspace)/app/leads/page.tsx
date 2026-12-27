import { readRecordRules, recordRulesToolbar } from "@/lib/record-rules-server";
import { RecordRulesFilter } from "@/components/data-table/record-rules-filter";
import { CreatedDateRangeFilter } from "@/components/data-table/created-date-range-filter";
import {
  createdDateRangeKeys,
  hasCreatedDateRange,
  parseCreatedDateRange,
  setCreatedDateRange,
} from "@/lib/created-date-range";
import { describeGroupedToolbarFilter } from "@/components/data-table/toolbar-active-filters-model";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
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
import {
  getLeadSources,
  getLeadStatuses,
  localizedName,
  memberNameMap,
  assignableOptions,
  memberOptions,
} from "@/features/crm/lookups";
import { AdvancedLeadFilter } from "@/features/leads/advanced-lead-filter";
import {
  emptyLeadGroup,
  hasLeadAdvancedFilter,
  leadAdvancedExpression,
  leadAdvancedKeys,
  parseLeadAdvancedFilter,
  setLeadAdvancedFilter,
} from "@/features/leads/advanced-lead-filter-model";
import { ArchivedDirectoryView, DirectoryArchiveLink } from "@/features/contacts/contact-archive-view";
import { first } from "@/lib/list-params";
import { SharedLeadView } from "@/features/leads/shared-lead-view";
import { sharedLeadPreset } from "@/features/leads/shared-lead-view-model";
import { LeadListView } from "@/features/leads/list-view";
import { Link } from "@/i18n/navigation";
import { readWorkspaceTableDefaults } from "@/components/data-table/workspace-table-default-read";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, parseListParams, type SearchParams } from "@/lib/list-params";
import { directoryBulkActions } from "@/features/records/bulk-options";
import { can, canWrite, fieldAccess, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { visibleWorkspaceFields, visibleWorkspaceFilters, workspaceListSearch } from "@/lib/workspace-list-visibility";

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
  const ar = locale === "ar";
  const url = new URLSearchParams();
  for (const [key, values] of Object.entries(sp)) {
    for (const value of Array.isArray(values) ? values : values === undefined ? [] : [values]) url.append(key, value);
  }
  const datesCopy = await getTranslations("createdDateFilter");
  const datesAllowed = visibleWorkspaceFields(ctx, "lead", ["created_at"]).length === 1;
  const safeProjection = needsSafeDirectory(ctx);
  const archiveView = first(sp.view) === "archived";
  if (hasCreatedDateRange(url) && (!datesAllowed || safeProjection || archiveView))
    return (
      <ErrorState
        title={datesCopy("unavailable")}
        action={
          <Link className={buttonClass("outline", "sm")} href={"/app/leads?" + setCreatedDateRange(url.toString())}>
            {datesCopy("clear")}
          </Link>
        }
      />
    );
  if (archiveView) return <ArchivedDirectoryView ctx={ctx} params={sp} directory="leads" />;
  if (needsSafeDirectory(ctx)) {
    const leads = await getTranslations("leads");
    const common = await getTranslations("common");
    const leadView = first(sp.view) === "converted" ? "converted" : first(sp.view) === "all" ? "all" : "active";
    return (
      <div className="space-y-3">
        <DirectoryArchiveLink ctx={ctx} directory="leads" />
        {hasLeadAdvancedFilter(url) ? (
          <ErrorState
            title={ar ? "التصفية المتقدمة غير متاحة لهذا العرض" : "Advanced filters are not available for this view"}
            action={
              <Link
                className={buttonClass("outline", "sm")}
                href={"/app/leads?" + setLeadAdvancedFilter(url.toString())}
              >
                {ar ? "مسح المجموعة" : "Clear group"}
              </Link>
            }
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Link className={buttonClass(leadView === "active" ? "primary" : "outline", "sm")} href="/app/leads">
            {common("active")}
          </Link>
          {visibleWorkspaceFields(ctx, "lead", ["converted_at"]).length > 0 && (
            <Link
              className={buttonClass(leadView === "converted" ? "primary" : "outline", "sm")}
              href="/app/leads?view=converted"
            >
              {leads("converted")}
            </Link>
          )}
          <Link className={buttonClass(leadView === "all" ? "primary" : "outline", "sm")} href="/app/leads?view=all">
            {common("all")}
          </Link>
        </div>
        <WorkspaceSafeDirectory
          ctx={ctx}
          entity="leads"
          page={sp.projectionPage}
          leadView={leadView}
          layout={sp.layout}
        />
      </div>
    );
  }
  const t = await getTranslations("leads");
  const tc = await getTranslations("common");
  const tp = await getTranslations("priority");
  const aging = await getTranslations("workspaceLeadAge");
  const list = parseListParams(sp, {
    sortable: visibleWorkspaceFields(ctx, "lead", SORTABLE),
    defaultSort: "created_at",
    filters: ["status", "source", "owner", "priority", "view"].filter(
      (key) => key !== "owner" || visibleWorkspaceFields(ctx, "lead", ["owner_id"]).length > 0,
    ),
  });
  const orgId = ctx.organization.id;
  const [statuses, sources, owners, names] = await Promise.all([
    getLeadStatuses(orgId),
    getLeadSources(orgId),
    memberOptions(orgId),
    memberNameMap(orgId),
  ]);

  const statusOptions = statuses
    .filter((s) => s.category !== "converted" && s.is_active)
    .map((s) => ({ value: s.id, label: localizedName(s, locale) }));
  const permitted = visibleWorkspaceFields(ctx, "lead", ["status_id", "priority"]);
  const priorityOptions = LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) }));
  const advancedStatuses = permitted.includes("status_id") ? statusOptions : [];
  const advanced = parseLeadAdvancedFilter(url, {
    status: advancedStatuses.map(({ value }) => value),
    priority: permitted.includes("priority"),
  });
  const dateRange = parseCreatedDateRange(url, datesAllowed);
  const chipCopy = await getTranslations("activeToolbarFilters");
  const leadGroup = advanced.ok ? advanced.group : null;
  const leadLabels = leadGroup
    ? [
        ...(leadGroup.status ? [advancedStatuses.find((option) => option.value === leadGroup.status)?.label] : []),
        ...(leadGroup.priority ? [priorityOptions.find((option) => option.value === leadGroup.priority)?.label] : []),
      ]
    : [];
  const filterGroups = [
    describeGroupedToolbarFilter(
      "lead-created",
      datesCopy("title"),
      createdDateRangeKeys,
      url,
      dateRange.ok && dateRange.range
        ? chipCopy("range", { from: dateRange.range.from, through: dateRange.range.through })
        : null,
    ),
    describeGroupedToolbarFilter(
      "lead-advanced",
      chipCopy("advanced"),
      leadAdvancedKeys,
      url,
      leadGroup && leadLabels.length && leadLabels.every(Boolean)
        ? chipCopy(leadGroup.mode === "all" ? "matchAll" : "matchAny", {
            conditions: leadLabels.join(ar ? "، " : ", "),
          })
        : null,
    ),
  ];
  const rules = await readRecordRules(ctx, "leads", url);
  const conditions = await recordRulesToolbar(ctx, "leads", url, rules);
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select(
      "id, full_name, email, phone, company_name, priority, score, estimated_value, currency, created_at, next_follow_up_at, owner_id, status_id, source_id, converted_at, archived_at, updated_at",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  const view = list.filters.view ?? "active";
  if (view === "active") query = query.is("archived_at", null).is("converted_at", null);
  else if (view === "converted") query = query.not("converted_at", "is", null);
  if (dateRange.ok && dateRange.range)
    query = query.gte("created_at", dateRange.range.start).lt("created_at", dateRange.range.end);
  if (list.filters.status) query = query.eq("status_id", list.filters.status);
  if (list.filters.source) query = query.eq("source_id", list.filters.source);
  if (list.filters.owner === "unassigned") query = query.is("owner_id", null);
  else if (list.filters.owner)
    query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.priority) query = query.eq("priority", list.filters.priority);
  const search = list.q
    ? workspaceListSearch(ctx, "lead", ["full_name", "email", "phone", "company_name"], list.q)
    : null;
  const expression = advanced.ok ? leadAdvancedExpression(advanced.group, search) : null;
  if (!advanced.ok || !dateRange.ok || (list.q && !search)) query = query.is("id", null);
  else if (expression) query = query.or(expression);
  query = rules.narrow(query);
  const [{ data, count, error }, workspaceDefaults, shared] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc", nullsFirst: false }).range(list.from, list.to),
    readWorkspaceTableDefaults(supabase, ctx, "leads"),
    datesAllowed && permitted.includes("priority")
      ? supabase.rpc("workspace_shared_lead_view", { p_org: orgId, p_operation: "read" })
      : null,
  ]);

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

  const archiveAllowed =
    canWrite(ctx, "leads.update") &&
    visibleWorkspaceFields(ctx, "lead", ["archive", "archived_at", "id", "updated_at"]).length === 4 &&
    ["archive", "archived_at"].every((key) => fieldAccess(ctx, "lead", key) === "edit");
  const bulkActions: BulkAction[] = [
    canWrite(ctx, "leads.assign") && {
      key: "assign",
      label: t("bulkAssign"),
      options: await assignableOptions(ctx, "leads.update"),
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
    archiveAllowed &&
      view === "active" && { key: "archive", label: t("bulkArchive"), confirm: tc("areYouSure"), pageOnly: true },
    ...(await directoryBulkActions(ctx, "leads")),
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
    ...(visibleWorkspaceFields(ctx, "lead", ["archive", "archived_at", "id", "updated_at"]).length === 4
      ? [{ key: "archived", label: t("archived") }]
      : []),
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
            {visibleWorkspaceFields(ctx, "lead", ["created_at", "full_name", "status_id"]).length === 3 ? (
              <Link href="/app/leads/aging" className={buttonClass("outline")}>
                {aging("title")}
              </Link>
            ) : null}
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
        <ErrorState title={t("listLoadError")} />
      ) : (
        <Card>
          <LeadListView
            columnScope={recordColumnScope("leads", ctx.organization.id, ctx.userId)}
            workspaceDefaults={workspaceDefaults}
            quickEdit={view === "active" && canWrite(ctx, "leads.update")}
            organizationId={orgId}
            rows={rows}
            columns={columns.filter((column) => visibleWorkspaceFields(ctx, "lead", [column.key]).length > 0)}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulkActions}
            filterGroups={[...filterGroups, ...conditions.filterGroups]}
            timezone={ctx.organization.timezone}
            exportHref={
              rules.ok && dateRange.ok && advanced.ok && can(ctx, "leads.export") ? "/api/export/leads" : undefined
            }
            toolbarExtra={
              <>
                <RecordRulesFilter {...conditions.panel} />
                {shared && !shared.error ? (
                  <SharedLeadView
                    key={orgId}
                    org={orgId}
                    published={sharedLeadPreset(shared.data)}
                    manageable={workspaceDefaults.canManage && workspaceDefaults.verified}
                    ar={ar}
                  />
                ) : null}
                {datesAllowed ? (
                  <CreatedDateRangeFilter
                    key={url.toString()}
                    range={dateRange.ok ? dateRange.range : null}
                    invalid={!dateRange.ok}
                  />
                ) : null}
                <AdvancedLeadFilter
                  key={url.toString()}
                  statuses={advancedStatuses}
                  priorities={permitted.includes("priority") ? priorityOptions : []}
                  applied={advanced.ok ? advanced.group : emptyLeadGroup}
                  invalid={!advanced.ok}
                />
              </>
            }
            filters={visibleWorkspaceFilters(ctx, "lead", [
              { key: "status", label: t("status"), options: statusOptions },
              {
                key: "source",
                label: t("source"),
                options: sources.map((s) => ({ value: s.id, label: localizedName(s, locale) })),
              },
              {
                key: "owner",
                label: tc("owner"),
                options: [
                  { value: "me", label: tc("you") },
                  { value: "unassigned", label: tc("unassigned") },
                  ...owners,
                ],
              },
              {
                key: "priority",
                label: tc("priority"),
                options: LEAD_PRIORITIES.map((p) => ({ value: p, label: tp(p) })),
              },
            ])}
            emptyTitle={
              !dateRange.ok
                ? datesCopy("invalid")
                : advanced.ok
                  ? t("emptyTitle")
                  : ar
                    ? "مجموعة التصفية غير صالحة"
                    : "The advanced filter group is invalid"
            }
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
