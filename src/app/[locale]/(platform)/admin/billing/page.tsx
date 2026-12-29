import { PageHeader } from "@/components/ui/page-header";
import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";

import { commercialTableLabels, OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import { optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import { OptimusTable } from "@/components/platform/optimus-table";

import { PlatformSavedViews } from "@/features/platform/audit-saved-filters";
import {
  billingRegisterFilters,
  billingRegisterQuery,
  invoiceStatuses as statuses,
} from "@/features/platform/billing-register";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { operationsCopy } from "@/features/platform/operations-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

const path = "/admin/billing";
type InvoiceRow = {
  id: string;
  invoice_number: string;
  status: (typeof statuses)[number];
  total: number;
  balance_due: number;
  currency: string;
  issue_date: string;
  due_date: string;
  organizations: { name: string } | null;
};

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("billing") };
}
export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("billing.read");
  const t = await getTranslations("admin"),
    tn = await getTranslations("nav"),
    tc = await getTranslations("common"),
    tq = await getTranslations("quotations");
  const c = operationsCopy(locale),
    ui = commercialCopy(locale);
  const raw = await searchParams;
  const canSearchOrg = canPlatform(access, "organizations.read");
  const filters = billingRegisterFilters(raw, canSearchOrg, new Date());
  const { aging, byOrg, list: lp, order: sort, status } = filters;
  const agingLabels =
    locale === "ar"
      ? {
          label: "عمر الرصيد المستحق (بتوقيت الإمارات)",
          current: "غير متأخر",
          "1-30": "متأخر 1–30 يومًا",
          "31-60": "متأخر 31–60 يومًا",
          "61+": "متأخر 61 يومًا فأكثر",
        }
      : {
          label: "Outstanding balance age (UAE time)",
          current: "Not past due",
          "1-30": "1–30 days past due",
          "31-60": "31–60 days past due",
          "61+": "61+ days past due",
        };
  const filtered = Boolean(lp.q || status || aging);
  const savedQuery = buildQueryString(
    {},
    {
      status,
      order: sort === "due" || sort === "balance" ? sort : undefined,
      aging: aging?.key,
    },
  );
  const db = await createClient();
  const [{ data, count, error }, totalInvoices, draftInvoices, paidInvoices] = await Promise.all([
    billingRegisterQuery(db, filters, true).range(lp.from, lp.to),
    db.from("billing_invoices").select("id", { count: "exact", head: true }),
    db.from("billing_invoices").select("id", { count: "exact", head: true }).eq("status", "draft"),
    db.from("billing_invoices").select("id", { count: "exact", head: true }).eq("status", "paid"),
  ]);
  const rows = (data ?? []) as unknown as InvoiceRow[];
  if (lp.page > 1 && (error?.code === "PGRST103" || (!error && (count ?? 0) > 0 && rows.length === 0))) {
    const queryString = new URLSearchParams();
    for (const [k, v] of Object.entries(raw)) {
      const val = first(v);
      if (k !== "page" && val) queryString.set(k, val);
    }
    redirect("/" + locale + path + (queryString.size ? "?" + queryString.toString() : ""));
  }
  const newInvoice = canPlatform(access, "billing.manage") ? (
    <Link href={path + "/new"} className={optimusCreateButtonClass()}>
      <Plus />
      {t("invoiceNew")}
    </Link>
  ) : undefined;
  const headers = [
    c.invoiceRef,
    t("organization"),
    tc("status"),
    tc("total"),
    t("balanceDue"),
    tq("issueDate"),
    t("dueDate"),
    ui.actions,
  ] as const;
  const toolbar = (
    <AdminListToolbar
      savedViews={<PlatformSavedViews area="billing" query={savedQuery} scopeKey={access.userId} locale={locale} />}
      searchPlaceholder={byOrg ? t("organization") : c.invoiceRef}
      resultCount={error ? undefined : (count ?? 0)}
      filters={[
        ...(canSearchOrg
          ? [
              {
                key: "field",
                label: c.invoiceSearch,
                options: [
                  { value: "invoice", label: c.invoiceRef },
                  { value: "organization", label: t("organization") },
                ],
              },
            ]
          : []),
        {
          key: "status",
          label: tc("status"),
          options: statuses.map((value) => ({ value, label: t("invoiceStatus." + value) })),
        },
        {
          key: "aging",
          label: agingLabels.label,
          options: (["current", "1-30", "31-60", "61+"] as const).map((value) => ({
            value,
            label: agingLabels[value],
          })),
        },
        {
          key: "order",
          label: ui.sort,
          options: [
            { value: "issued", label: c.issuedNewest },
            { value: "due", label: c.dueFirst },
            { value: "balance", label: c.lowestBalance },
          ],
        },
      ]}
    />
  );
  return (
    <>
      <PageHeader
        title={tn("billing")}
        description={t("manualBilling")}
        actions={
          <>
            <Link href="/admin/billing/payments" className={buttonClass("outline")}>
              {locale === "ar" ? "سجل الدفعات" : "Payment register"}
            </Link>
            {newInvoice}
          </>
        }
      />
      <OptimusListMetrics
        locale={locale}
        items={[
          {
            label: locale === "ar" ? "إجمالي الفواتير" : "Total invoices",
            value: totalInvoices.error ? null : totalInvoices.count,
          },
          {
            label: t("invoiceStatus.draft"),
            color: 1,
            href: path + "?status=draft",
            value: draftInvoices.error ? null : draftInvoices.count,
          },
          {
            label: t("invoiceStatus.paid"),
            color: 3,
            href: path + "?status=paid",
            value: paidInvoices.error ? null : paidInvoices.count,
          },
        ]}
      />
      <Card className={!error ? "border-0 bg-transparent shadow-none" : undefined}>
        {error ? (
          <ErrorState
            title={ui.loadFailed}
            body={ui.loadHelp}
            action={
              <a href={"/" + locale + path} className={buttonClass("outline")}>
                {ui.retry}
              </a>
            }
          />
        ) : (
          <OptimusTable
            id="commercial-billing"
            allowExport={canPlatform(access, "billing.manage")}
            sync={{ table: "billing", account: access.userId }}
            toolbar={toolbar}
            csvLink={
              canPlatform(access, "billing.manage") && (count ?? 0) > 0
                ? {
                    label: locale === "ar" ? "تصدير الفواتير المطابقة (CSV)" : "Export matching invoices (CSV)",
                    href:
                      "/api/admin/billing.csv" +
                      buildQueryString(
                        {},
                        { q: lp.q, status, aging: aging?.key, order: sort, field: byOrg ? "organization" : null },
                      ),
                  }
                : undefined
            }
            emptyState={
              !!rows.length ? undefined : (
                <EmptyState
                  title={filtered ? ui.noMatches : c.noInvoices}
                  body={filtered ? undefined : c.noInvoicesBody}
                  action={
                    filtered ? (
                      <Link href={path} className={buttonClass("outline")}>
                        {ui.clear}
                      </Link>
                    ) : (
                      newInvoice
                    )
                  }
                />
              )
            }
            columns={[
              { key: "invoice", label: headers[0], required: true },
              { key: "workspace", label: headers[1], required: false },
              { key: "status", label: headers[2], required: false },
              { key: "total", label: headers[3], required: false, className: "whitespace-nowrap" },
              {
                key: "balance",
                label: headers[4],
                className: "whitespace-nowrap",
                sort: {
                  direction: sort === "balance" ? "desc" : undefined,
                  href: path + buildQueryString(raw, { order: "balance", page: null }),
                },
              },
              {
                key: "issue",
                label: headers[5],
                className: "whitespace-nowrap",
                sort: {
                  direction: sort === "due" || sort === "balance" ? undefined : "desc",
                  href: path + buildQueryString(raw, { order: "issued", page: null }),
                },
              },
              {
                key: "due",
                label: headers[6],
                className: "whitespace-nowrap",
                sort: {
                  direction: sort === "due" ? "asc" : undefined,
                  href: path + buildQueryString(raw, { order: "due", page: null }),
                },
              },
              { key: "actions", label: headers[7], required: true },
            ]}
            labels={commercialTableLabels(locale, c.noInvoices)}
            rows={rows.map((i) => {
              const href = path + "/" + i.id;
              return {
                key: i.id,
                cells: {
                  invoice: (
                    <>
                      <Link href={href} className="font-semibold hover:underline">
                        {i.invoice_number}
                      </Link>
                    </>
                  ),
                  workspace: <>{i.organizations?.name ?? "—"}</>,
                  status: (
                    <>
                      <StatusBadge status={i.status} label={t("invoiceStatus." + i.status)} />
                    </>
                  ),
                  total: <>{formatCurrency(i.total, i.currency, locale)}</>,
                  balance: <>{i.status === "void" ? "—" : formatCurrency(i.balance_due, i.currency, locale)}</>,
                  issue: <>{formatDate(i.issue_date, locale)}</>,
                  due: <>{formatDate(i.due_date, locale)}</>,
                  actions: (
                    <>
                      <AdminRowAction href={href} label={c.openInvoice} kind="view" />
                    </>
                  ),
                },
              };
            })}
            footer={
              rows.length ? <AdminListPagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} /> : undefined
            }
          />
        )}
      </Card>
    </>
  );
}
