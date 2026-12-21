import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Plus, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { WorkspaceDirectoryTable } from "@/features/crm/workspace-directory-table";
import type { BulkAction, ColumnSpec } from "@/components/data-table/record-table";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { companyOptions, memberNameMap, memberOptions } from "@/features/crm/lookups";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { can, canWrite, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("contacts");
  return { title: t("title") };
}

export default async function ContactsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("contacts.read");
  const t = await getTranslations("contacts");
  const tc = await getTranslations("common");
  const list = parseListParams(await searchParams, {
    sortable: ["created_at", "full_name", "email"],
    defaultSort: "created_at",
    filters: ["owner", "company"],
  });
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  let query = supabase
    .from("contacts")
    .select("id, full_name, email, phone, job_title, owner_id, created_at, companies(name)", { count: "exact" })
    .eq("organization_id", orgId)
    .is("deleted_at", null);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.filters.company) query = query.eq("company_id", list.filters.company);
  if (list.q) {
    const q = escapeSearch(list.q);
    query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,job_title.ilike.%${q}%`);
  }
  const [{ data, count }, names, owners, companies] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc" }).range(list.from, list.to),
    memberNameMap(orgId),
    memberOptions(orgId),
    companyOptions(orgId),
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
    canWrite(ctx, "contacts.update") && { key: "assign", label: tc("assignTo"), options: owners },
    canWrite(ctx, "contacts.delete") && {
      key: "delete",
      label: tc("delete"),
      destructive: true,
      confirm: tc("cannotUndo"),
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
            entity="contacts"
            rows={rows}
            columns={columns}
            total={count ?? 0}
            page={list.page}
            pageSize={list.pageSize}
            sort={list.sort}
            direction={list.direction}
            bulkActions={bulk}
            timezone={ctx.organization.timezone}
            exportHref={can(ctx, "contacts.export") ? "/api/export/contacts" : undefined}
            filters={[
              { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
              { key: "company", label: tc("company"), options: companies },
            ]}
            emptyTitle={t("emptyTitle")}
            emptyBody={t("emptyBody")}
          />
        </Card>
      </WorkspaceDirectoryFrame>
    </>
  );
}
