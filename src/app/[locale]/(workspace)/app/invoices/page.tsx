import { Banknote, CalendarClock, Plus, Wallet } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
import { commercialTableLabels, OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import { quotationContentVisible } from "@/features/quotations/pdf-model";
import {
  salesInvoiceFilters,
  salesInvoiceSettings,
  salesInvoiceState,
  workspaceToday,
} from "@/features/sales-invoices/model";
import { canCreateSalesInvoice } from "@/features/sales-invoices/related";
import { SalesInvoiceSettingsDialog } from "@/features/sales-invoices/settings-dialog";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

type Summary = {
  currency: string;
  open_total: number;
  open_count: number;
  overdue_total: number;
  overdue_count: number;
  received_month: number;
};

export async function generateMetadata() {
  return { title: (await getTranslations("salesInvoices"))("title") };
}

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("quotations.read");
  if (!quotationContentVisible(ctx)) notFound();
  const [t, tc, locale, params, db] = await Promise.all([
    getTranslations("salesInvoices"),
    getTranslations("common"),
    getLocale(),
    searchParams,
    createClient(),
  ]);
  const org = ctx.organization.id;
  const today = workspaceToday(ctx.organization.timezone);
  const list = parseListParams(params, {
    sortable: ["created_at", "invoice_number", "due_date", "total"],
    defaultSort: "created_at",
    filters: ["status", "owner"],
  });
  let query = db
    .from("sales_invoices")
    .select(
      "id,invoice_number,title,status,currency,issue_date,due_date,total,balance_due,owner_id,companies(name),contacts(full_name)",
      { count: "exact" },
    )
    .eq("organization_id", org);
  const status = salesInvoiceFilters.find((value) => value === list.filters.status);
  if (status === "open" || status === "overdue") query = query.in("status", ["issued", "partially_paid"]);
  else if (status) query = query.eq("status", status);
  if (status === "overdue") query = query.lt("due_date", today);
  if (list.filters.owner) query = query.eq("owner_id", list.filters.owner === "me" ? ctx.userId : list.filters.owner);
  if (list.q) {
    const q = escapeSearch(list.q);
    query = query.or(`invoice_number.ilike.%${q}%,title.ilike.%${q}%`);
  }
  const canSetUp = canWrite(ctx, "settings.manage") && canWrite(ctx, "quotations.manage");
  const [{ data, count, error }, summary, names, owners, settings] = await Promise.all([
    query.order(list.sort, { ascending: list.direction === "asc" }).range(list.from, list.to),
    db.rpc("sales_invoice_summary", { p_org: org }),
    memberNameMap(org),
    memberOptions(org),
    canSetUp
      ? db.from("organization_settings").select("invoice_settings").eq("organization_id", org).maybeSingle()
      : null,
  ]);
  // The workspace's own currency first. Different currencies are never added together.
  const sums = [...((summary.data ?? []) as Summary[])].sort(
    (a, b) => Number(b.currency === ctx.organization.currency) - Number(a.currency === ctx.organization.currency),
  );
  const [main, ...others] = sums;
  const showCompany = fieldAccess(ctx, "company", "name") !== "hidden";
  const showContact = fieldAccess(ctx, "contact", "full_name") !== "hidden";
  const sort = (key: string) => {
    const direction = list.sort === key ? list.direction : undefined;
    return {
      direction,
      href:
        "/app/invoices" +
        buildQueryString(params, { sort: key, dir: direction === "asc" ? "desc" : "asc", page: null }),
    };
  };
  const columns = [
    { key: "invoice_number", label: t("number"), required: true, sort: sort("invoice_number") },
    { key: "customer", label: t("customer") },
    { key: "status", label: t("status") },
    { key: "total", label: t("total"), className: "whitespace-nowrap text-end tabular-nums", sort: sort("total") },
    { key: "balance", label: t("balance"), className: "whitespace-nowrap text-end tabular-nums" },
    { key: "due_date", label: t("dueDate"), className: "whitespace-nowrap", sort: sort("due_date") },
    { key: "owner", label: tc("owner") },
  ];
  const filters = [
    {
      key: "status",
      label: t("status"),
      options: salesInvoiceFilters.map((value) => ({ value, label: t(`filters.${value}`) })),
    },
    { key: "owner", label: tc("owner"), options: [{ value: "me", label: tc("you") }, ...owners] },
  ];
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            {settings?.data ? (
              <SalesInvoiceSettingsDialog value={salesInvoiceSettings(settings.data.invoice_settings)} />
            ) : null}
            {canCreateSalesInvoice(ctx) ? (
              <Link href="/app/invoices/new" className={buttonClass("primary")}>
                <Plus aria-hidden />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      {main ? (
        <div className="mb-4 space-y-2">
          <OptimusListMetrics
            locale={locale}
            items={[
              {
                label: t("openTotal"),
                value: formatCurrency(main.open_total, main.currency, locale),
                caption: t("invoiceCount", { count: main.open_count }),
                icon: Wallet,
                skipShare: true,
                color: 1,
                href: "/app/invoices?status=open",
              },
              {
                label: t("overdueTotal"),
                value: formatCurrency(main.overdue_total, main.currency, locale),
                caption: t("invoiceCount", { count: main.overdue_count }),
                icon: CalendarClock,
                skipShare: true,
                color: 5,
                href: "/app/invoices?status=overdue",
              },
              {
                label: t("receivedMonth"),
                value: formatCurrency(main.received_month, main.currency, locale),
                caption: t("inCurrency", { currency: main.currency }),
                icon: Banknote,
                skipShare: true,
                color: 3,
              },
            ]}
          />
          {others.length ? (
            <p className="text-13 text-muted">
              {t("otherCurrencies")}:{" "}
              {others
                .map((row) => `${formatCurrency(row.open_total, row.currency, locale)} (${t("openTotal")})`)
                .join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <Card>
          <AdminListToolbar filters={filters} searchPlaceholder={t("searchPlaceholder")} />
          <ErrorState title={t("loadError")} />
        </Card>
      ) : (
        <OptimusTable
          allowCards
          adjustable
          id="workspace-invoices"
          columns={columns}
          labels={commercialTableLabels(locale, t("emptyTitle"))}
          toolbar={
            <AdminListToolbar filters={filters} searchPlaceholder={t("searchPlaceholder")} resultCount={count ?? 0} />
          }
          footer={<AdminListPagination total={count ?? 0} page={list.page} pageSize={list.pageSize} />}
          emptyState={<EmptyState title={t("emptyTitle")} body={t("emptyBody")} />}
          rows={data.map((row) => {
            const state = salesInvoiceState(row.status, row.due_date, today);
            const company = showCompany ? (row.companies as unknown as { name: string } | null)?.name : null;
            const contact = showContact ? (row.contacts as unknown as { full_name: string } | null)?.full_name : null;
            return {
              key: row.id,
              cells: {
                invoice_number: (
                  <Link href={"/app/invoices/" + row.id} className="block min-w-32 hover:underline">
                    <span className="block font-medium">{row.invoice_number ?? t("states.draft")}</span>
                    <span className="block text-xs break-words text-muted">{row.title}</span>
                  </Link>
                ),
                customer: company ?? contact ?? "—",
                status: <StatusBadge status={state} label={t(`states.${state}`)} />,
                total: formatCurrency(row.total, row.currency, locale),
                balance:
                  row.status === "draft" || row.status === "void"
                    ? "—"
                    : formatCurrency(row.balance_due, row.currency, locale),
                due_date: formatDate(row.due_date, locale),
                owner: (row.owner_id && names.get(row.owner_id)) || "—",
              },
            };
          })}
        />
      )}
    </>
  );
}
