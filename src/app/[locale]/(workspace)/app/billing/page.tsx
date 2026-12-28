import { InvoiceDesignPicker } from "@/features/billing/invoice-design-picker";
import { WorkspaceBillingSummary } from "@/features/billing/workspace-billing-summary";
import { billingBalanceLimit } from "@/features/billing/workspace-billing-summary-model";
import { WorkspaceBillingReminders } from "@/features/billing/workspace-billing-reminders";
import { reminderDate, reminderStatuses, reminderThrough } from "@/features/billing/workspace-billing-reminders-model";
import { acknowledgedPaymentIds, acknowledgmentCopy } from "@/features/billing/payment-acknowledgment-model";
import { BillingContactCard } from "@/features/billing/billing-contact-card";
import { InvoiceTransferReferencePanel } from "@/features/billing/invoice-transfer-reference-panel";
import { getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { issuedInvoiceStatuses, workspaceInvoiceFilters } from "@/features/billing/workspace-invoices-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { buildQueryString, escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

const path = "/app/billing";
const columns =
  "id,invoice_number,status,currency,issue_date,due_date,total,amount_paid,credit_total,balance_due" as const;
const detailLimit = 100;

export default async function WorkspaceBilling({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("settings.manage");
  const { locale } = await params,
    sp = await searchParams;
  const c = await getTranslations("workspaceInvoices"),
    admin = await getTranslations("admin"),
    common = await getTranslations("common"),
    quotes = await getTranslations("quotations");
  const history = await getTranslations("billingHistory");
  const parsed = workspaceInvoiceFilters(sp);
  const list = parseListParams(sp, { sortable: [], defaultSort: "issue_date" });
  const db = await createClient();
  const base = () =>
    db
      .from("billing_invoices")
      .select(columns, { count: "exact" })
      .eq("organization_id", ctx.organization.id)
      .neq("status", "draft")
      .not("issued_at", "is", null);
  const today = reminderDate(new Date());
  const reminders = await base()
    .in("status", [...reminderStatuses])
    .gt("balance_due", 0)
    .lte("due_date", reminderThrough(today))
    .order("due_date")
    .order("id")
    .limit(10);
  const outstanding = () =>
    base()
      .in("status", [...reminderStatuses])
      .gt("balance_due", 0);
  const [balances, overdueCount, upcomingCount] = await Promise.all([
    outstanding().order("id").limit(billingBalanceLimit),
    outstanding().lt("due_date", today).limit(1),
    outstanding().gte("due_date", today).limit(1),
  ]);
  const balanceCounts =
    balances.error || overdueCount.error || upcomingCount.error
      ? null
      : { outstanding: balances.count, overdue: overdueCount.count, upcoming: upcomingCount.count };
  let q = base();
  if (parsed.status) q = q.eq("status", parsed.status);
  if (parsed.from) q = q.gte("issue_date", parsed.from);
  if (parsed.to) q = q.lte("issue_date", parsed.to);
  if (list.q) q = q.ilike("invoice_number", "%" + escapeSearch(list.q) + "%");
  const [invoices, selected] = await Promise.all([
    parsed.invalidDate ? null : q.order("issue_date", { ascending: false }).order("id").range(list.from, list.to),
    parsed.invoice ? base().eq("id", parsed.invoice).maybeSingle() : null,
  ]);
  const invoice = selected?.error ? null : selected?.data;
  const [items, payments] = invoice
    ? await Promise.all([
        db
          .from("billing_invoice_items")
          .select("id,description,quantity,unit_price,line_total", { count: "exact" })
          .eq("invoice_id", invoice.id)
          .order("sort_order")
          .order("id")
          .limit(detailLimit),
        db
          .from("billing_payments")
          .select("id,paid_on,amount", { count: "exact" })
          .eq("invoice_id", invoice.id)
          .eq("organization_id", ctx.organization.id)
          .order("paid_on", { ascending: false })
          .order("id")
          .limit(detailLimit),
      ])
    : [null, null];
  const acknowledgment = acknowledgmentCopy(locale);
  const receiptLookup =
    invoice && !payments?.error && payments?.data?.length
      ? await db.rpc("workspace_reconciled_payment_ids", {
          p_org: ctx.organization.id,
          p_invoice: invoice.id,
          p_ids: payments.data.map((p) => p.id),
        })
      : null;
  const receiptIds = acknowledgedPaymentIds.safeParse(receiptLookup?.data ?? []);
  const availableReceipts = new Set(!receiptLookup?.error && receiptIds.success ? receiptIds.data : []);
  const money = (v: number | string, code: string) => formatCurrency(v, code, locale);
  const day = (v: string | null) => formatDate(v, locale);
  const status = (v: string) => admin(`invoiceStatus.${v}` as "invoiceStatus.issued");
  const toolbar = (
    <AdminListToolbar
      searchPlaceholder={c("search")}
      filters={[
        {
          key: "status",
          label: common("status"),
          options: issuedInvoiceStatuses.map((value) => ({ value, label: status(value) })),
        },
        { key: "from", type: "date", label: c("from") },
        { key: "to", type: "date", label: c("to") },
      ]}
    />
  );
  return (
    <OptimusCreateFrame
      title={c("title")}
      description={c("description")}
      actions={
        <div className="flex flex-wrap gap-2">
          {canWrite(ctx, "settings.manage") ? (
            <Link href="/app/support?category=billing&new=billing" className={buttonClass("outline", "sm")}>
              {c("billingSupport")}
            </Link>
          ) : null}
          <Link href="/app/billing/history" className={buttonClass("outline", "sm")}>
            {history("title")}
          </Link>
          <Link href="/app/settings/subscription" className={buttonClass("outline", "sm")}>
            {c("subscription")}
          </Link>
        </div>
      }
    >
      <WorkspaceBillingSummary
        raw={balances.error ? null : balances.data}
        today={today}
        locale={locale}
        exactCounts={balanceCounts}
      />
      <WorkspaceBillingReminders
        raw={reminders.error ? null : reminders.data}
        today={today}
        locale={locale}
        exactCount={reminders.count}
      />
      {invoices?.error || parsed.invalidDate ? (
        <Card>
          {toolbar}
          <ErrorState title={c(parsed.invalidDate ? "badDates" : "loadError")} />
        </Card>
      ) : (
        <OptimusTable
          adjustable
          id="workspace-issued-invoices"
          toolbar={toolbar}
          columns={[
            { key: "number", label: c("invoice"), required: true },
            { key: "status", label: common("status") },
            { key: "issue", label: quotes("issueDate") },
            { key: "due", label: admin("dueDate") },
            { key: "total", label: quotes("grandTotal") },
            { key: "balance", label: admin("balanceDue") },
          ]}
          labels={{ columns: c("columns"), reset: c("reset"), empty: c("empty") }}
          rows={(invoices?.data ?? []).map((i) => ({
            key: i.id,
            cells: {
              number: (
                <Link className="font-medium hover:underline" href={path + buildQueryString(sp, { invoice: i.id })}>
                  {i.invoice_number}
                </Link>
              ),
              status: <StatusBadge status={i.status} label={status(i.status)} />,
              issue: day(i.issue_date),
              due: day(i.due_date),
              total: money(i.total, i.currency),
              balance: money(i.balance_due, i.currency),
            },
          }))}
          footer={
            (invoices?.count ?? 0) > 0 ? (
              <AdminListPagination page={list.page} pageSize={list.pageSize} total={invoices?.count ?? 0} />
            ) : undefined
          }
        />
      )}
      {parsed.invalidInvoice || (parsed.invoice && !invoice) ? (
        <Card>
          <ErrorState title={c(selected?.error ? "loadError" : "invoiceUnavailable")} />
        </Card>
      ) : null}
      {invoice ? (
        <Card>
          <CardHeader
            title={invoice.invoice_number}
            actions={
              <div className="flex flex-wrap gap-2">
                <Link href={path + buildQueryString(sp, { invoice: null })} className={buttonClass("outline", "sm")}>
                  {c("close")}
                </Link>
                <InvoiceDesignPicker
                  size="sm"
                  href={`/api/invoices/${invoice.id}/pdf?workspace=1&locale=${locale}`}
                  label={c("pdf")}
                  number={invoice.invoice_number}
                />
              </div>
            }
          />
          <CardBody className="space-y-4">
            <DescriptionList
              items={[
                { label: common("status"), value: status(invoice.status) },
                { label: quotes("issueDate"), value: day(invoice.issue_date) },
                { label: admin("dueDate"), value: day(invoice.due_date) },
                { label: quotes("grandTotal"), value: money(invoice.total, invoice.currency) },
                { label: admin("collected"), value: money(invoice.amount_paid, invoice.currency) },
                { label: c("credits"), value: money(invoice.credit_total, invoice.currency) },
                { label: admin("balanceDue"), value: money(invoice.balance_due, invoice.currency) },
              ]}
            />
            <section>
              <h2 className="font-semibold">{c("items")}</h2>
              {items?.error ? (
                <ErrorState title={c("loadError")} />
              ) : !items?.data?.length ? (
                <EmptyState title={c("noItems")} />
              ) : (
                <ul className="divide-y divide-border">
                  {items.data.map((row) => (
                    <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                      <span className="break-words">{row.description}</span>
                      <span>
                        {formatNumber(Number(row.quantity), locale)} × {money(row.unit_price, invoice.currency)} ·{" "}
                        {money(row.line_total, invoice.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {(items?.count ?? 0) > detailLimit ? <p className="text-xs text-muted">{c("limited")}</p> : null}
            </section>
            <section>
              <h2 className="font-semibold">{c("payments")}</h2>
              <p className="text-xs text-muted">{acknowledgment.historyHelp}</p>
              {payments?.error ? (
                <ErrorState title={c("loadError")} />
              ) : !payments?.data?.length ? (
                <EmptyState title={c("noPayments")} />
              ) : (
                <ul className="divide-y divide-border">
                  {payments.data.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <time dateTime={row.paid_on}>{day(row.paid_on)}</time>
                      <span>{money(row.amount, invoice.currency)}</span>
                      {availableReceipts.has(row.id) ? (
                        <a
                          className={buttonClass("outline", "sm")}
                          href={`/api/payments/${row.id}/acknowledgment?locale=${locale}`}
                          aria-label={`${acknowledgment.download}: ${day(row.paid_on)}, ${money(row.amount, invoice.currency)}`}
                        >
                          {acknowledgment.download}
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {receiptLookup && (receiptLookup.error || !receiptIds.success) ? (
                <p className="text-xs text-muted">{acknowledgment.unavailable}</p>
              ) : null}
              {(payments?.count ?? 0) > detailLimit ? <p className="text-xs text-muted">{c("limited")}</p> : null}
            </section>
          </CardBody>
        </Card>
      ) : null}
      {invoice ? (
        <InvoiceTransferReferencePanel
          organization={ctx.organization.id}
          invoice={invoice.id}
          locale={locale}
          canManage={canWrite(ctx, "settings.manage")}
        />
      ) : null}
      <BillingContactCard org={ctx.organization.id} editable={canWrite(ctx, "settings.manage")} />
    </OptimusCreateFrame>
  );
}
