import { Banknote, CalendarClock, ReceiptText, Wallet } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Meter } from "@/components/ui/figures";
import { Breadcrumb } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";
import { InvoiceDesignPicker } from "./invoice-design-picker";
import { InvoiceTransferReferencePanel } from "./invoice-transfer-reference-panel";
import { acknowledgedPaymentIds, acknowledgmentCopy } from "./payment-acknowledgment-model";

const detailLimit = 100;

/** One issued invoice: what was charged, what was paid and what is left. */
export async function WorkspaceInvoiceView({
  ctx,
  locale,
  id,
  closeHref,
}: {
  ctx: WorkspaceContext;
  locale: string;
  /** Empty when the address does not hold a valid invoice. */
  id: string | null;
  closeHref: string;
}) {
  const [c, admin, quotes, db] = await Promise.all([
    getTranslations("workspaceInvoices"),
    getTranslations("admin"),
    getTranslations("quotations"),
    createClient(),
  ]);
  const selected = id
    ? await db
        .from("billing_invoices")
        .select("id,invoice_number,status,currency,issue_date,due_date,total,amount_paid,credit_total,balance_due")
        .eq("organization_id", ctx.organization.id)
        .neq("status", "draft")
        .not("issued_at", "is", null)
        .eq("id", id)
        .maybeSingle()
    : null;
  const invoice = selected?.error ? null : selected?.data;
  const close = (
    <Link href={closeHref} className={buttonClass("outline", "sm")}>
      {c("close")}
    </Link>
  );
  if (!invoice)
    return (
      <OptimusCreateFrame title={c("title")} actions={close}>
        <Card>
          <ErrorState title={c(selected?.error ? "loadError" : "invoiceUnavailable")} />
        </Card>
      </OptimusCreateFrame>
    );
  const [items, payments] = await Promise.all([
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
  ]);
  const acknowledgment = acknowledgmentCopy(locale);
  const receiptLookup =
    !payments.error && payments.data.length
      ? await db.rpc("workspace_reconciled_payment_ids", {
          p_org: ctx.organization.id,
          p_invoice: invoice.id,
          p_ids: payments.data.map((p) => p.id),
        })
      : null;
  const receiptIds = acknowledgedPaymentIds.safeParse(receiptLookup?.data ?? []);
  const availableReceipts = new Set(!receiptLookup?.error && receiptIds.success ? receiptIds.data : []);
  const money = (value: number | string) => formatCurrency(value, invoice.currency, locale);
  const day = (value: string | null) => formatDate(value, locale);
  const total = Number(invoice.total);
  const settled = total > 0 ? ((total - Number(invoice.balance_due)) / total) * 100 : 0;
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(settled / 100);
  return (
    <OptimusCreateFrame
      title={invoice.invoice_number}
      breadcrumbs={<Breadcrumb items={[{ label: c("title"), href: closeHref }, { label: invoice.invoice_number }]} />}
      actions={
        <>
          {close}
          <InvoiceDesignPicker
            size="sm"
            href={`/api/invoices/${invoice.id}/pdf?workspace=1&locale=${locale}`}
            label={c("pdf")}
            number={invoice.invoice_number}
          />
        </>
      }
    >
      <div className="grid gap-3 min-[30rem]:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={quotes("grandTotal")}
          value={money(invoice.total)}
          hint={quotes("issueDate") + ": " + day(invoice.issue_date)}
          icon={<ReceiptText />}
          color="documents"
        />
        <StatCard label={admin("collected")} value={money(invoice.amount_paid)} icon={<Banknote />} color="progress" />
        <StatCard label={c("credits")} value={money(invoice.credit_total)} icon={<Wallet />} color="people" />
        <StatCard
          label={admin("balanceDue")}
          value={money(invoice.balance_due)}
          hint={admin("dueDate") + ": " + day(invoice.due_date)}
          icon={<CalendarClock />}
          color="money"
          tone={invoice.status === "overdue" ? "danger" : "default"}
        />
      </div>
      <Card>
        <CardBody className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <StatusBadge
            status={invoice.status}
            label={admin(`invoiceStatus.${invoice.status}` as "invoiceStatus.issued")}
          />
          {invoice.status === "void" ? null : (
            <div className="flex min-w-48 flex-1 items-center gap-3">
              <Meter label={c("settled", { percent })} percent={settled} />
              <span className="shrink-0 text-sm font-medium tabular-nums">{c("settled", { percent })}</span>
            </div>
          )}
        </CardBody>
      </Card>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader title={c("items")} />
          {items.error ? (
            <ErrorState title={c("loadError")} />
          ) : !items.data.length ? (
            <EmptyState title={c("noItems")} />
          ) : (
            <ul className="divide-y divide-border px-4 sm:px-5">
              {items.data.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium break-words">
                      <bdi>{row.description}</bdi>
                    </p>
                    <p className="mt-0.5 text-13 text-muted tabular-nums">
                      {formatNumber(Number(row.quantity), locale)} × {money(row.unit_price)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums">{money(row.line_total)}</span>
                </li>
              ))}
            </ul>
          )}
          {(items.count ?? 0) > detailLimit ? <p className="px-5 pb-4 text-xs text-muted">{c("limited")}</p> : null}
        </Card>
        <Card className="min-w-0">
          <CardHeader title={c("payments")} description={acknowledgment.historyHelp} />
          {payments.error ? (
            <ErrorState title={c("loadError")} />
          ) : !payments.data.length ? (
            <EmptyState title={c("noPayments")} />
          ) : (
            <ul className="divide-y divide-border px-4 sm:px-5">
              {payments.data.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-semibold tabular-nums">{money(row.amount)}</p>
                    <time className="text-13 text-muted" dateTime={row.paid_on}>
                      {day(row.paid_on)}
                    </time>
                  </div>
                  {availableReceipts.has(row.id) ? (
                    <a
                      className={buttonClass("outline", "sm")}
                      href={`/api/payments/${row.id}/acknowledgment?locale=${locale}`}
                      aria-label={`${acknowledgment.download}: ${day(row.paid_on)}, ${money(row.amount)}`}
                    >
                      {acknowledgment.download}
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {receiptLookup && (receiptLookup.error || !receiptIds.success) ? (
            <p className="px-5 pb-4 text-xs text-muted">{acknowledgment.unavailable}</p>
          ) : null}
          {(payments.count ?? 0) > detailLimit ? <p className="px-5 pb-4 text-xs text-muted">{c("limited")}</p> : null}
        </Card>
      </div>
      <InvoiceTransferReferencePanel
        organization={ctx.organization.id}
        invoice={invoice.id}
        locale={locale}
        canManage={canWrite(ctx, "settings.manage")}
      />
    </OptimusCreateFrame>
  );
}
