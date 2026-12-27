import { PageHeader } from "@/components/ui/page-header";
import { readRecordRules, recordRulesToolbar } from "@/lib/record-rules-server";
import { RecordRulesFilter } from "@/components/data-table/record-rules-filter";
import { dealAgeRequestTime } from "@/features/deals/deal-age-clock";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { ErrorState } from "@/components/ui/feedback";
import { optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import { OptimusCommercialScreen } from "@/features/platform/optimus-commercial-ui";
import { KanbanSquare, Plus, Upload } from "lucide-react";
import { canUseImport } from "@/features/imports/safety";
import { DeletedRecordsLink, DeletedRecordsView } from "@/features/records/deleted-records-view";
import { getTranslations } from "next-intl/server";
import { dealAgeThresholds, openDealAgeDays, parseDealAgeFilter } from "@/features/deals/deal-age-model";
import { AdvancedDealFilter } from "@/features/deals/advanced-deal-filter";
import {
  dealAdvancedExpression,
  dealAdvancedKeys,
  dealGroupStatuses,
  emptyDealGroup,
  hasDealFilterGroup,
  parseDealFilterGroup,
  setDealFilterGroup,
} from "@/features/deals/advanced-deal-filter-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { WorkspaceListSavedView } from "@/components/data-table/workspace-list-view";
import { readWorkspaceTableDefaults } from "@/components/data-table/workspace-table-default-read";
import { EntityTable } from "@/components/data-table/entity-table";
import { describeGroupedToolbarFilter } from "@/components/data-table/toolbar-active-filters-model";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  getAllPipelines,
  localizedName,
  memberNameMap,
  assignableOptions,
  memberOptions,
} from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { visibleWorkspaceFields, visibleWorkspaceFilters, workspaceListSearch } from "@/lib/workspace-list-visibility";

export async function generateMetadata() {
  const t = await getTranslations("deals");
  return { title: t("title") };
}

export default async function DealsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("deals.read");
  const sp = await searchParams;
  if (sp.view === "deleted") return <DeletedRecordsView ctx={ctx} table="deals" params={sp} />;
  const ar = locale === "ar";
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    for (const entry of Array.isArray(value) ? value : value === undefined ? [] : [value]) url.append(key, entry);
  }
  const [t, importCopy] = await Promise.all([getTranslations("deals"), getTranslations("imports")]);
  const now = dealAgeRequestTime();
  const ageAllowed =
    !needsSafeDirectory(ctx) && visibleWorkspaceFields(ctx, "deal", ["status", "created_at"]).length === 2;
  const ageFilter = parseDealAgeFilter(url, ageAllowed, now);
  if (needsSafeDirectory(ctx))
    return (
      <>
        {hasDealFilterGroup(url) ? (
          <ErrorState
            title={ar ? "التصفية المتقدمة غير متاحة لهذا العرض" : "Advanced filters are unavailable for this view"}
            action={
              <Link className={buttonClass("outline", "sm")} href={"/app/deals?" + setDealFilterGroup(url.toString())}>
                {ar ? "مسح المجموعة" : "Clear group"}
              </Link>
            }
          />
        ) : null}
        {!ageFilter.ok ? (
          <ErrorState
            title={t("ageUnavailable")}
            action={
              <Link className={buttonClass("outline", "sm")} href="/app/deals">
                {t("ageClear")}
              </Link>
            }
          />
        ) : null}
        <WorkspaceSafeDirectory ctx={ctx} entity="deals" page={sp.projectionPage} layout={sp.layout} />
      </>
    );
  const tc = await getTranslations("common");
  const list = parseListParams(sp, {
    sortable: visibleWorkspaceFields(ctx, "deal", [
      "created_at",
      "name",
      "value",
      "expected_close_date",
      "probability",
    ]),
    defaultSort: "created_at",
    filters: ["status", "owner", "pipeline", "stage"].filter(
      (key) => key !== "owner" || visibleWorkspaceFields(ctx, "deal", ["owner_id"]).length > 0,
    ),
  });
  const orgId = ctx.organization.id;
  const [pipelines, names, owners] = await Promise.all([
    getAllPipelines(orgId),
    memberNameMap(orgId),
    memberOptions(orgId),
  ]);
  const stageById = new Map(pipelines.flatMap((p) => p.stages.map((s) => [s.id, s])));
  const visible = visibleWorkspaceFields(ctx, "deal", ["status", "stage_id", "expected_close_date"]);
  const statuses = visible.includes("status") ? dealGroupStatuses.map((value) => ({ value, label: t(value) })) : [];
  const stages = visible.includes("stage_id")
    ? pipelines.flatMap((p) =>
        p.stages.map((stage) => ({
          value: stage.id,
          label: p.name + " · " + localizedName(stage, locale),
        })),
      )
    : [];
  const dates = visible.includes("expected_close_date");
  const advanced = parseDealFilterGroup(url, {
    status: visible.includes("status"),
    stages: stages.map(({ value }) => value),
    closeDate: dates,
  });
  const chipCopy = await getTranslations("activeToolbarFilters");
  const dealGroup = advanced.ok ? advanced.group : null;
  const dealLabels = dealGroup
    ? [
        ...(dealGroup.status ? [statuses.find((option) => option.value === dealGroup.status)?.label] : []),
        ...(dealGroup.stage ? [stages.find((option) => option.value === dealGroup.stage)?.label] : []),
        ...(dealGroup.from && dealGroup.to ? [chipCopy("range", { from: dealGroup.from, through: dealGroup.to })] : []),
      ]
    : [];
  const filterGroups = [
    describeGroupedToolbarFilter(
      "deal-advanced",
      chipCopy("advanced"),
      dealAdvancedKeys,
      url,
      dealGroup && dealLabels.length && dealLabels.every(Boolean)
        ? chipCopy(dealGroup.mode === "all" ? "matchAll" : "matchAny", {
            conditions: dealLabels.join(ar ? "، " : ", "),
          })
        : null,
    ),
    describeGroupedToolbarFilter(
      "deal-stage",
      t("stage"),
      ["stage"],
      url,
      url.getAll("stage").length === 1
        ? (stages.find((option) => option.value === url.get("stage"))?.label ?? null)
        : null,
    ),
  ];
  const rules = await readRecordRules(ctx, "deals", url);
  const conditions = await recordRulesToolbar(ctx, "deals", url, rules);
  const supabase = await createClient();
  let query = supabase
    .from("deals")
    .select(
      "id, name, status, value, currency, probability, expected_close_date, stage_id, pipeline_id, owner_id, created_at, contacts(full_name), companies(name)",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  if (ageFilter.ok && ageFilter.cutoff) query = query.eq("status", "open").lte("created_at", ageFilter.cutoff);
  if (list.filters.status) query = query.eq("status", list.filters.status);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.pipeline) query = query.eq("pipeline_id", list.filters.pipeline);
  if (list.filters.stage) query = query.eq("stage_id", list.filters.stage);
  const search = list.q ? workspaceListSearch(ctx, "deal", ["name"], list.q) : null;
  const expression = advanced.ok ? dealAdvancedExpression(advanced.group, search) : null;
  if (!ageFilter.ok || !advanced.ok || (list.q && !search)) query = query.is("id", null);
  else if (expression) query = query.or(expression);
  query = rules.narrow(query);
  const [{ data, count, error }, defaults] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc", nullsFirst: false }).range(list.from, list.to),
    readWorkspaceTableDefaults(supabase, ctx, "deals"),
  ]);
  const scope = recordColumnScope("deals", orgId, ctx.userId);

  const rows = (data ?? []).map((d) => {
    const stage = stageById.get(d.stage_id);
    return redactFields(ctx, "deal", {
      ...d,
      ...(ageAllowed ? { open_age_days: openDealAgeDays(d.status, d.created_at, now) } : {}),
      stage_name: stage ? localizedName(stage, locale) : "—",
      stage_tone: stage?.kind === "won" ? "green" : stage?.kind === "lost" ? "red" : stage?.color,
      weighted: Math.round((Number(d.value) * (d.probability ?? stage?.probability ?? 0)) / 100),
      contact_name: (d.contacts as unknown as { full_name: string } | null)?.full_name ?? null,
      company_name: (d.companies as unknown as { name: string } | null)?.name ?? null,
      owner_name: d.owner_id ? names.get(d.owner_id) : null,
    });
  });
  const columns: ColumnSpec[] = [
    { key: "name", label: t("name"), type: "link", href: "/app/deals", subKey: "company_name", sortable: true },
    { key: "stage_name", label: t("stage"), type: "badge", toneKey: "stage_tone" },
    { key: "value", label: tc("value"), type: "currency", sortable: true, align: "end" },
    { key: "weighted", label: t("weighted"), type: "currency", align: "end", hideOnMobile: true },
    { key: "expected_close_date", label: t("expectedClose"), type: "date", sortable: true },
    ...(ageAllowed
      ? [{ key: "open_age_days", label: t("ageDays"), type: "number" as const, align: "end" as const }]
      : []),
    { key: "contact_name", label: t("contact"), hideOnMobile: true },
    { key: "owner_name", label: tc("owner"), type: "user" },
  ];
  const bulk: BulkAction[] = [
    canWrite(ctx, "deals.update") && {
      key: "assign",
      label: tc("assignTo"),
      options: await assignableOptions(ctx, "deals.update"),
    },
    canWrite(ctx, "deals.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: (await getTranslations("confirmActions"))("record.body"),
    },
  ].filter(Boolean) as BulkAction[];

  return (
    <OptimusCommercialScreen>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <DeletedRecordsLink table="deals" />
            <Link href="/app/deals/board" className={buttonClass("outline")}>
              <KanbanSquare />
              {t("board")}
            </Link>
            {canUseImport(ctx, "deal", true) ? (
              <Link href="/app/deals/import" className={buttonClass("outline")}>
                <Upload />
                {importCopy("title")}
              </Link>
            ) : null}
            {canWrite(ctx, "deals.create") ? (
              <Link href="/app/deals/new" className={optimusCreateButtonClass()}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      {error ? (
        <ErrorState title={locale === "ar" ? "تعذر تحميل السجلات" : "Could not load records"} />
      ) : (
        <Card>
          <EntityTable
            entity="deals"
            rows={rows}
            columns={columns.filter(
              (column) =>
                visibleWorkspaceFields(ctx, "deal", [column.key]).length > 0 &&
                (column.key !== "contact_name" || can(ctx, "contacts.read")),
            )}
            columnScope={scope}
            workspaceDefaults={defaults}
            quickEdit={canWrite(ctx, "deals.update")}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulk}
            filterGroups={[...filterGroups, ...conditions.filterGroups]}
            timezone={ctx.organization.timezone}
            exportHref={
              rules.ok && ageFilter.ok && advanced.ok && can(ctx, "deals.export") ? "/api/export/deals" : undefined
            }
            toolbarExtra={
              <WorkspaceListSavedView entity="deals" scope={scope} sort={list.sort} direction={list.direction} />
            }
            moreFilters={
              <>
                <RecordRulesFilter {...conditions.panel} />
                <AdvancedDealFilter
                  key={url.toString()}
                  statuses={statuses}
                  stages={stages}
                  dates={dates}
                  applied={advanced.ok ? advanced.group : emptyDealGroup}
                  invalid={!advanced.ok}
                />
              </>
            }
            filters={visibleWorkspaceFilters(ctx, "deal", [
              {
                key: "status",
                label: tc("status"),
                options: [
                  { value: "open", label: t("open") },
                  { value: "won", label: t("won") },
                  { value: "lost", label: t("lost") },
                ],
              },
              {
                key: "pipeline",
                label: t("pipeline"),
                options: pipelines.map((p) => ({ value: p.id, label: p.name })),
              },
              ...(ageAllowed
                ? [
                    {
                      key: "ageMin",
                      label: t("ageFilter"),
                      options: dealAgeThresholds.map((value) => ({
                        value,
                        label: t("ageAtLeast", { days: Number(value) }),
                      })),
                    },
                  ]
                : []),
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
            ])}
            emptyTitle={
              !ageFilter.ok
                ? t("ageUnavailable")
                : advanced.ok
                  ? t("emptyTitle")
                  : ar
                    ? "مجموعة التصفية غير صالحة"
                    : "The advanced filter group is invalid"
            }
            emptyBody={t("emptyBody")}
          />
        </Card>
      )}
    </OptimusCommercialScreen>
  );
}
