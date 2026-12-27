import { readRecordRules, recordRulesToolbar, toSearchParams } from "@/lib/record-rules-server";
import { RecordRulesFilter } from "@/components/data-table/record-rules-filter";
import { ArchivedDirectoryView, DirectoryArchiveLink } from "@/features/contacts/contact-archive-view";
import { DeletedDirectoryLink, DeletedDirectoryView } from "@/features/crm/directory-restore-view";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { readWorkspaceTableDefaults } from "@/components/data-table/workspace-table-default-read";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { WorkspaceDirectoryTable } from "@/features/crm/workspace-directory-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { memberNameMap, assignableOptions, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import {
  companyClassificationChoices,
  COMPANY_CLASSIFICATION_SAMPLE_LIMIT,
  validCompanyClassification,
} from "@/lib/company-classification";
import { first, parseListParams, type SearchParams } from "@/lib/list-params";
import { directoryBulkActions } from "@/features/records/bulk-options";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { visibleWorkspaceFields, visibleWorkspaceFilters, workspaceListSearch } from "@/lib/workspace-list-visibility";

export async function generateMetadata() {
  const t = await getTranslations("companies");
  return { title: t("title") };
}

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("companies.read");
  const params = await searchParams;
  if (first(params.view) === "archived")
    return <ArchivedDirectoryView ctx={ctx} params={params} directory="companies" />;
  if (first(params.view) === "deleted") return <DeletedDirectoryView ctx={ctx} entity="companies" params={params} />;
  if (needsSafeDirectory(ctx))
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <DirectoryArchiveLink ctx={ctx} directory="companies" />
          <DeletedDirectoryLink entity="companies" />
        </div>
        <WorkspaceSafeDirectory ctx={ctx} entity="companies" page={params.projectionPage} layout={params.layout} />
      </div>
    );
  const t = await getTranslations("companies");
  const tc = await getTranslations("common");
  const archive = await getTranslations("contactArchive");
  const list = parseListParams(params, {
    sortable: visibleWorkspaceFields(ctx, "company", ["created_at", "name", "industry", "annual_revenue"]),
    defaultSort: "name",
    defaultDirection: "asc",
    filters: ["owner", "size"].filter(
      (key) => key !== "owner" || visibleWorkspaceFields(ctx, "company", ["owner_id"]).length > 0,
    ),
  });
  for (const field of ["industry", "segment"] as const) {
    const value = first(params[field]);
    if (value && visibleWorkspaceFields(ctx, "company", [field]).length && validCompanyClassification(field, value))
      list.filters[field] = value;
  }
  const orgId = ctx.organization.id;
  const url = toSearchParams(params);
  const rules = await readRecordRules(ctx, "companies", url);
  const conditions = await recordRulesToolbar(ctx, "companies", url, rules);
  const supabase = await createClient();
  let query = supabase
    .from("companies")
    .select(
      "id, name, industry, segment, size_range, website, phone, annual_revenue, owner_id, created_at, contacts(count)",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .is("archived_at", null)
    .is("contacts.deleted_at", null)
    .is("contacts.archived_at", null);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.segment) query = query.eq("segment", list.filters.segment);
  if (list.filters.industry) query = query.eq("industry", list.filters.industry);
  if (list.filters.size) query = query.eq("size_range", list.filters.size);
  if (list.q) {
    const expression = workspaceListSearch(ctx, "company", ["name", "industry", "segment", "website"], list.q);
    query = expression ? query.or(expression) : query.is("id", null);
  }
  query = rules.narrow(query);
  const [{ data, count }, names, owners, classification] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc", nullsFirst: false }).range(list.from, list.to),
    memberNameMap(orgId),
    memberOptions(orgId),
    supabase
      .from("companies")
      .select("industry,segment")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .order("id")
      .limit(COMPANY_CLASSIFICATION_SAMPLE_LIMIT + 1),
  ]);
  const choices = companyClassificationChoices(classification.data ?? []);
  const rows = (data ?? []).map((c) =>
    redactFields(ctx, "company", {
      ...c,
      contacts_count: (c.contacts as unknown as { count: number }[])?.[0]?.count ?? 0,
      owner_name: c.owner_id ? names.get(c.owner_id) : null,
      currency: ctx.organization.currency,
    }),
  );
  const columns: ColumnSpec[] = [
    { key: "name", label: tc("name"), type: "link", href: "/app/companies", subKey: "website", sortable: true },
    { key: "industry", label: t("industry"), sortable: true },
    { key: "segment", label: t("segment") },
    { key: "size_range", label: t("size") },
    { key: "contacts_count", label: archive("activeCount"), type: "number", align: "end" },
    {
      key: "annual_revenue",
      label: t("annualRevenue"),
      type: "currency",
      sortable: true,
      align: "end",
      hideOnMobile: true,
    },
    { key: "owner_name", label: tc("owner"), type: "user" },
  ];
  const defaults = await readWorkspaceTableDefaults(supabase, ctx, "companies");
  const bulk: BulkAction[] = [
    canWrite(ctx, "companies.update") && {
      key: "assign",
      label: tc("assignTo"),
      options: await assignableOptions(ctx, "companies.update"),
    },
    ...(await directoryBulkActions(ctx, "companies")),
    canWrite(ctx, "companies.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: (await getTranslations("confirmActions"))("record.body"),
    },
  ].filter(Boolean) as BulkAction[];

  return (
    <>
      <WorkspaceDirectoryFrame
        kind="companies"
        mode="list"
        title={t("title")}
        actions={
          <>
            <div className="flex flex-wrap gap-2">
              <DirectoryArchiveLink ctx={ctx} directory="companies" />
              <DeletedDirectoryLink entity="companies" />
            </div>
            {canWrite(ctx, "companies.import") ? (
              <Link href="/app/companies/import" className={buttonClass("outline")}>
                <Upload />
                {tc("import")}
              </Link>
            ) : null}
            {canWrite(ctx, "companies.create") ? (
              <Link href="/app/companies/new" className={buttonClass("gradient")}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      >
        <Card>
          {(classification.error || choices.limited) && (
            <p role="status" className="px-4 pt-3 text-xs text-muted">
              {t(classification.error ? "classificationUnavailable" : "classificationLimited")}
            </p>
          )}
          <WorkspaceDirectoryTable
            columnScope={recordColumnScope("companies", ctx.organization.id, ctx.userId)}
            workspaceDefaults={defaults}
            quickEdit={canWrite(ctx, "companies.update")}
            entity="companies"
            rows={rows}
            columns={columns.filter((column) => visibleWorkspaceFields(ctx, "company", [column.key]).length > 0)}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            timelineFields={
              visibleWorkspaceFields(ctx, "company", ["created_at"]).length
                ? [{ key: "created_at", label: tc("createdAt") }]
                : undefined
            }
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            filterGroups={conditions.filterGroups}
            toolbarExtra={<RecordRulesFilter {...conditions.panel} />}
            exportHref={rules.ok && can(ctx, "companies.export") ? "/api/export/companies" : undefined}
            filters={visibleWorkspaceFilters(ctx, "company", [
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
              ...(["industry", "segment"] as const)
                .filter(
                  (field) => visibleWorkspaceFields(ctx, "company", [field]).length > 0 && choices[field].length > 0,
                )
                .map((field) => ({ key: field, label: t(field), options: choices[field] })),
              {
                key: "size",
                label: t("size"),
                options: ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"].map((s) => ({
                  value: s,
                  label: s,
                })),
              },
            ])}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
          />
        </Card>
      </WorkspaceDirectoryFrame>
    </>
  );
}
