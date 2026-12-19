import { AdminListPagination, AdminListToolbar, AdminRowAction } from "@/components/platform/admin-list-controls";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";

import {
  OptimusCommercialHeader as PageHeader,
  commercialTableLabels,
  OptimusSortHeading,
} from "@/features/platform/optimus-commercial-ui";
import { OptimusTable } from "@/components/platform/optimus-table";

import { commercialCopy } from "@/features/platform/commercial-copy";
import { operationsCopy } from "@/features/platform/operations-copy";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, escapeSearch, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

const path = "/admin/billing";
const statuses = ["draft", "issued", "partially_paid", "paid", "overdue", "void"] as const;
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
  const sort = first(raw.order);
  const canSearchOrg = canPlatform(access, "organizations.read");
  const byOrg = canSearchOrg && first(raw.field) === "organization";
  const lp = parseListParams(raw, {
    sortable: ["issue_date", "due_date", "balance_due"],
    defaultSort: "issue_date",
    filters: ["status"],
  });
  const status = statuses.find((s) => s === lp.filters.status);
  const filtered = Boolean(lp.q || status);
  const db = await createClient();
  const relation = byOrg && lp.q ? "organizations!inner(name)" : "organizations(name)";
  let query = db
    .from("billing_invoices")
    .select("id,invoice_number,status,total,balance_due,currency,issue_date,due_date," + relation, { count: "exact" })
    .order(sort === "due" ? "due_date" : sort === "balance" ? "balance_due" : "issue_date", {
      ascending: sort === "due",
    })
    .order("id")
    .range(lp.from, lp.to);
  if (status) query = query.eq("status", status);
  if (lp.q) query = query.ilike(byOrg ? "organizations.name" : "invoice_number", "%" + escapeSearch(lp.q) + "%");
  const { data, count, error } = await query;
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
    <Link href={path + "/new"} className={buttonClass()}>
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
      searchPlaceholder={byOrg ? t("organization") : c.invoiceRef}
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
      <PageHeader area="billing" title={tn("billing")} description={t("manualBilling")} actions={newInvoice} />
      <Card className={rows.length ? "border-0 bg-transparent shadow-none" : undefined}>
        {!error && !rows.length ? <div className="p-4">{toolbar}</div> : null}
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
        ) : !rows.length ? (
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
        ) : (
          <>
            <OptimusTable
              id="commercial-billing"
              toolbar={toolbar}
              columns={[
                { key: "invoice", label: headers[0], required: true },
                { key: "workspace", label: headers[1], required: false },
                { key: "status", label: headers[2], required: false },
                { key: "total", label: headers[3], required: false, className: "whitespace-nowrap" },
                { key: "balance", label: headers[4], required: false, className: "whitespace-nowrap" },
                {
                  key: "issue",
                  label: headers[5],
                  className: "whitespace-nowrap",
                  heading: (
                    <OptimusSortHeading
                      label={headers[5]}
                      direction={sort === "due" || sort === "balance" ? undefined : "desc"}
                      href={path + buildQueryString(raw, { order: "issued", page: null })}
                    />
                  ),
                },
                {
                  key: "due",
                  label: headers[6],
                  className: "whitespace-nowrap",
                  heading: (
                    <OptimusSortHeading
                      label={headers[6]}
                      direction={sort === "due" ? "asc" : undefined}
                      href={path + buildQueryString(raw, { order: "due", page: null })}
                    />
                  ),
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
              footer={<AdminListPagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} />}
            />
          </>
        )}
      </Card>
    </>
  );
}
