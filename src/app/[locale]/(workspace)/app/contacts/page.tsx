import { readRecordRules, recordRulesToolbar, toSearchParams } from "@/lib/record-rules-server";
import { RecordRulesFilter } from "@/components/data-table/record-rules-filter";
import { ArchivedContactsView, ContactArchiveLink } from "@/features/contacts/contact-archive-view";
import { DeletedDirectoryLink, DeletedDirectoryView } from "@/features/crm/directory-restore-view";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { readWorkspaceTableDefaults } from "@/components/data-table/workspace-table-default-read";
import { WorkspaceDirectoryTable } from "@/features/crm/workspace-directory-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { companyOptions, memberNameMap, assignableOptions, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, parseListParams, type SearchParams } from "@/lib/list-params";
import { directoryBulkActions } from "@/features/records/bulk-options";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { visibleWorkspaceFields, visibleWorkspaceFilters, workspaceListSearch } from "@/lib/workspace-list-visibility";

export async function generateMetadata() {
  const t = await getTranslations("contacts");
  return { title: t("title") };
}

export default async function ContactsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("contacts.read");
  const params = await searchParams;
  if (first(params.view) === "archived") return <ArchivedContactsView ctx={ctx} params={params} />;
  if (first(params.view) === "deleted") return <DeletedDirectoryView ctx={ctx} entity="contacts" params={params} />;
  if (needsSafeDirectory(ctx))
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <ContactArchiveLink ctx={ctx} />
          <DeletedDirectoryLink entity="contacts" />
        </div>
        <WorkspaceSafeDirectory ctx={ctx} entity="contacts" page={params.projectionPage} layout={params.layout} />
      </div>
    );
  const t = await getTranslations("contacts");
  const tc = await getTranslations("common");
  const list = parseListParams(params, {
    sortable: visibleWorkspaceFields(ctx, "contact", ["created_at", "full_name", "email"]),
    defaultSort: "created_at",
    filters: ["owner", "company"].filter(
      (key) => key !== "owner" || visibleWorkspaceFields(ctx, "contact", ["owner_id"]).length > 0,
    ),
  });
  const orgId = ctx.organization.id;
  const url = toSearchParams(params);
  const rules = await readRecordRules(ctx, "contacts", url);
  const conditions = await recordRulesToolbar(ctx, "contacts", url, rules);
  const supabase = await createClient();
  let query = supabase
    .from("contacts")
    .select("id, full_name, email, phone, job_title, owner_id, created_at, companies(name)", { count: "exact" })
    .eq("organization_id", orgId)
    .is("deleted_at", null)
    .is("archived_at", null);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.company) query = query.eq("company_id", list.filters.company);
  if (list.q) {
    const expression = workspaceListSearch(ctx, "contact", ["full_name", "email", "phone", "job_title"], list.q);
    query = expression ? query.or(expression) : query.is("id", null);
  }
  query = rules.narrow(query);
  const [{ data, count }, names, owners, companies, workspaceDefaults] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc" }).range(list.from, list.to),
    memberNameMap(orgId),
    memberOptions(orgId),
    companyOptions(orgId, list.filters.company),
    readWorkspaceTableDefaults(supabase, ctx, "contacts"),
  ]);
  const rows = (data ?? []).map((c) =>
    redactFields(ctx, "contact", {
      ...c,
      company_name: (c.companies as unknown as { name: string } | null)?.name ?? null,
      owner_name: c.owner_id ? names.get(c.owner_id) : null,
    }),
  );
  const columns: ColumnSpec[] = [
    { key: "full_name", label: tc("name"), type: "link", href: "/app/contacts", subKey: "job_title", sortable: true },
    { key: "company_name", label: tc("company") },
    { key: "email", label: tc("email"), sortable: true },
    { key: "phone", label: tc("phone") },
    { key: "owner_name", label: tc("owner"), type: "user" },
    { key: "created_at", label: tc("createdAt"), type: "relative", sortable: true },
  ];
  const bulk: BulkAction[] = [
    canWrite(ctx, "contacts.update") && {
      key: "assign",
      label: tc("assignTo"),
      options: await assignableOptions(ctx, "contacts.update"),
    },
    ...(await directoryBulkActions(ctx, "contacts")),
    canWrite(ctx, "contacts.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: (await getTranslations("confirmActions"))("record.body"),
    },
  ].filter(Boolean) as BulkAction[];

  return (
    <>
      <WorkspaceDirectoryFrame
        kind="contacts"
        mode="list"
        title={t("title")}
        actions={
          <>
            <div className="flex flex-wrap gap-2">
              <ContactArchiveLink ctx={ctx} />
              <DeletedDirectoryLink entity="contacts" />
            </div>
            {canWrite(ctx, "contacts.import") ? (
              <Link href="/app/contacts/import" className={buttonClass("outline")}>
                <Upload />
                {tc("import")}
              </Link>
            ) : null}
            {canWrite(ctx, "contacts.create") ? (
              <Link href="/app/contacts/new" className={buttonClass("gradient")}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      >
        <Card>
          <WorkspaceDirectoryTable
            workspaceDefaults={workspaceDefaults}
            quickEdit={canWrite(ctx, "contacts.update")}
            columnScope={recordColumnScope("contacts", ctx.organization.id, ctx.userId)}
            entity="contacts"
            rows={rows}
            columns={columns.filter((column) => visibleWorkspaceFields(ctx, "contact", [column.key]).length > 0)}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            filterGroups={conditions.filterGroups}
            toolbarExtra={<RecordRulesFilter {...conditions.panel} />}
            exportHref={rules.ok && can(ctx, "contacts.export") ? "/api/export/contacts" : undefined}
            filters={visibleWorkspaceFilters(ctx, "contact", [
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
              { key: "company", label: tc("company"), options: companies },
            ])}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
          />
        </Card>
      </WorkspaceDirectoryFrame>
    </>
  );
}
