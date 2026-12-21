import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { WorkspaceDirectoryTable } from "@/features/crm/workspace-directory-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("companies");
  return { title: t("title") };
}

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("companies.read");
  const t = await getTranslations("companies");
  const tc = await getTranslations("common");
  const list = parseListParams(await searchParams, {
    sortable: ["created_at", "name", "industry", "annual_revenue"],
    defaultSort: "name",
    defaultDirection: "asc",
    filters: ["owner", "segment", "size"],
  });
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  let query = supabase
    .from("companies")
    .select(
      "id, name, industry, segment, size_range, website, phone, annual_revenue, owner_id, created_at, contacts(count)",
      { count: "exact" },
    )
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.segment) query = query.eq("segment", list.filters.segment);
  if (list.filters.size) query = query.eq("size_range", list.filters.size);
  if (list.q) {
    const q = escapeSearch(list.q);
    query = query.or(`name.ilike.%${q}%,industry.ilike.%${q}%,website.ilike.%${q}%`);
  }
  const [{ data, count }, names, owners] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc", nullsFirst: false }).range(list.from, list.to),
    memberNameMap(orgId),
    memberOptions(orgId),
  ]);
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
    { key: "contacts_count", label: t("contacts"), type: "number", align: "end" },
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
  const bulk: BulkAction[] = [
    canWrite(ctx, "companies.update") && { key: "assign", label: tc("assignTo"), options: owners },
    canWrite(ctx, "companies.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: tc("cannotUndo"),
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
          <WorkspaceDirectoryTable
            entity="companies"
            rows={rows}
            columns={columns}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            exportHref={can(ctx, "companies.export") ? "/api/export/companies" : undefined}
            filters={[
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
              {
                key: "size",
                label: t("size"),
                options: ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"].map((s) => ({
                  value: s,
                  label: s,
                })),
              },
            ]}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
          />
        </Card>
      </WorkspaceDirectoryFrame>
    </>
  );
}
