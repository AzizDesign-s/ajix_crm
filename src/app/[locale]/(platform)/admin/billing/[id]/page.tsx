import { InvoiceDesignPicker } from "@/features/billing/invoice-design-picker";
import { PageHeader } from "@/components/ui/page-header";
import { BillingContactCard } from "@/features/billing/billing-contact-card";
import { InvoiceTransferReferencePanel } from "@/features/billing/invoice-transfer-reference-panel";
import { Pencil, ReceiptText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { InvoiceActions } from "@/features/platform/invoice-actions";
import { invoiceReviewCopy } from "@/features/platform/invoice-review-copy";
import { verifyInvoiceSettlement } from "@/features/platform/invoice-review-model";
import { InvoiceBuilder } from "@/features/platform/invoice-builder";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { operationsCopy } from "@/features/platform/operations-copy";
import { first, type SearchParams } from "@/lib/list-params";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("billing") };
}

export default async function InvoiceDetail({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, id } = await params;
  const access = await requirePlatform("billing.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const tq = await getTranslations("quotations");
  const supabase = await createClient();
  const c = operationsCopy(locale),
    ui = commercialCopy(locale);
  const review = invoiceReviewCopy(locale);
  const ar = locale === "ar";
  const detail = ar
    ? { billedTo: "إلى", summary: "ملخص الدفع", actions: "إجراءات الفاتورة" }
    : { billedTo: "Bill to", summary: "Payment summary", actions: "Invoice actions" };
  const editing = first((await searchParams).view) === "edit";
  const manage = canPlatform(access, "billing.manage");
  const path = "/admin/billing/" + id;
  const { data: inv, error } = await supabase
    .from("billing_invoices")
    .select("*, organizations(name)")
    .eq("id", id)
    .maybeSingle();
  if (error)
    return (
      <ErrorState
        title={ui.loadFailed}
        body={ui.loadHelp}
        action={
          <Link href="/admin/billing" className={buttonClass("outline")}>
            {tn("billing")}
          </Link>
        }
      />
    );
  if (!inv) notFound();
  const [
    { data: items, error: itemsError },
    { data: payments, error: paymentsError, count: paymentCount },
    { data: credits, error: creditsError, count: creditCount },
  ] = await Promise.all([
    supabase.from("billing_invoice_items").select("*").eq("invoice_id", id).order("sort_order"),
    supabase.from("billing_payments").select("*", { count: "exact" }).eq("invoice_id", id).order("paid_on"),
    supabase
      .from("billing_credit_adjustments")
      .select("*", { count: "exact" })
      .eq("invoice_id", id)
      .order("created_at"),
  ]);
  const money = (v: number) => formatCurrency(v, inv.currency, locale);
  const orgName = (inv.organizations as unknown as { name: string } | null)?.name ?? "—";
  if (itemsError || paymentsError || creditsError)
    return (
      <ErrorState
        title={c.documentError}
        body={ui.loadHelp}
        action={
          <a href={"/" + locale + path} className={buttonClass("outline")}>
            {ui.retry}
          </a>
        }
      />
    );
  const settlement = verifyInvoiceSettlement(inv, payments ?? [], credits ?? [], {
    payments: paymentCount,
    credits: creditCount,
  });
  if (editing && manage && inv.status === "draft")
    return (
      <>
        <PageHeader
          title={c.editDraft + " · " + inv.invoice_number}
          description={orgName}
          breadcrumbs={[
            { label: tn("billing"), href: "/admin/billing" },
            { label: inv.invoice_number, href: path },
            { label: c.editDraft },
          ]}
        />
        <InvoiceBuilder
          organizations={[{ value: inv.organization_id, label: orgName, currency: inv.currency }]}
          initial={{
            id: inv.id,
            organization_id: inv.organization_id,
            issue_date: inv.issue_date,
            due_date: inv.due_date,
            notes: inv.notes ?? "",
            items: (items ?? []).map((i) => ({
              description: i.description,
              quantity: String(i.quantity),
              unit_price: String(i.unit_price),
              discount_amount: String(i.discount_amount),
              tax_rate: String(i.tax_rate),
            })),
          }}
        />
      </>
    );
  return (
    <>
      <PageHeader
        title={inv.invoice_number}
        description={orgName}
        breadcrumbs={[{ label: tn("billing"), href: "/admin/billing" }, { label: inv.invoice_number }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {manage && inv.status === "draft" ? (
              <Link href={path + "?view=edit"} className={buttonClass("primary", "md")}>
                <Pencil aria-hidden="true" />
                {c.editDraft}
              </Link>
            ) : null}
            <InvoiceDesignPicker
              href={"/api/invoices/" + inv.id + "/pdf?locale=" + locale}
              label={inv.status === "draft" ? c.pdfPreview : c.pdf}
              number={inv.invoice_number}
            />
          </div>
        }
      />
      {inv.status === "draft" ? (
        <Alert className="mb-4" title={t("invoiceStatus.draft")}>
          {c.draftStatusHelp}
        </Alert>
      ) : null}
      {inv.void_reason ? (
        <Alert tone="danger" className="mb-4">
          {inv.void_reason}
        </Alert>
      ) : null}
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="border-b border-border bg-surface-muted/40 px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
                  <ReceiptText size={19} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted">{detail.billedTo}</p>
                  <Link
                    href={"/admin/organizations/" + inv.organization_id + "?tab=billing"}
                    className="text-base font-semibold break-words hover:underline"
                  >
                    {orgName}
                  </Link>
                </div>
              </div>
              <StatusBadge status={inv.status} label={t(("invoiceStatus." + inv.status) as "invoiceStatus.paid")} />
            </div>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
              {[
                { label: tq("issueDate"), value: formatDate(inv.issue_date, locale) },
                { label: t("dueDate"), value: formatDate(inv.due_date, locale) },
                { label: tc("currency"), value: inv.currency },
              ].map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-1 font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <CardHeader title={tq("lineItems")} className="border-b-0 px-5 sm:px-6" />
          <div
            className="max-w-full overflow-x-auto focus-visible:outline"
            role="region"
            aria-label={tq("lineItems")}
            tabIndex={0}
          >
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="border-y border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th scope="col" className="py-3 ps-5 pe-4 text-start font-medium sm:ps-6">
                    {tq("item")}
                  </th>
                  <th scope="col" className="px-4 py-3 text-end font-medium">
                    {tq("quantity")}
                  </th>
                  <th scope="col" className="px-4 py-3 text-end font-medium">
                    {tq("unitPrice")}
                  </th>
                  <th scope="col" className="px-4 py-3 text-end font-medium">
                    {ui.discountAmount}
                  </th>
                  <th scope="col" className="px-4 py-3 text-end font-medium">
                    {tq("tax")}
                  </th>
                  <th scope="col" className="py-3 ps-4 pe-5 text-end font-medium sm:pe-6">
                    {tq("lineTotal")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(items ?? []).map((i) => (
                  <tr key={i.id}>
                    <td className="min-w-40 py-3 ps-5 pe-4 font-medium [overflow-wrap:anywhere] sm:ps-6">
                      {i.description}
                    </td>
                    <td className="tabular px-4 py-3 text-end whitespace-nowrap">{Number(i.quantity)}</td>
                    <td className="tabular px-4 py-3 text-end whitespace-nowrap">{money(i.unit_price)}</td>
                    <td className="tabular px-4 py-3 text-end whitespace-nowrap">{money(i.discount_amount)}</td>
                    <td className="tabular px-4 py-3 text-end whitespace-nowrap">{Number(i.tax_rate)}%</td>
                    <td className="tabular py-3 ps-4 pe-5 text-end font-semibold whitespace-nowrap sm:pe-6">
                      {money(i.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CardBody className="border-t border-border px-5 py-5 sm:px-6">
            <dl className="ms-auto max-w-xs space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">{tq("subtotal")}</dt>
                <dd className="tabular">{money(inv.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{tq("discountTotal")}</dt>
                <dd className="tabular">{money(inv.discount_total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{tq("taxTotal")}</dt>
                <dd className="tabular">{money(inv.tax_total)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-base font-semibold">
                <dt>{tq("grandTotal")}</dt>
                <dd className="tabular">{money(inv.total)}</dd>
              </div>
            </dl>
            {inv.notes ? (
              <section className="mt-6 border-t border-border pt-4">
                <h2 className="text-sm font-semibold">{tc("notes")}</h2>
                <p className="mt-2 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-muted">{inv.notes}</p>
              </section>
            ) : null}
          </CardBody>
        </Card>
        <div className="min-w-0 space-y-5">
          <BillingContactCard org={inv.organization_id} editable={false} />
          <Card>
            <CardHeader title={detail.summary} />
            <CardBody className="space-y-4">
              <div className="rounded-lg border border-border bg-surface-muted/50 p-4">
                <p className="text-xs font-medium text-muted">{review.outstanding}</p>
                <p
                  className={
                    inv.status === "void"
                      ? "mt-2 text-sm font-semibold"
                      : "tabular mt-2 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]"
                  }
                >
                  {inv.status === "void" ? review.void : money(inv.balance_due)}
                </p>
              </div>
              <dl className="space-y-2.5 text-sm">
                {[
                  { label: review.total, value: money(inv.total) },
                  { label: review.payments, value: money(inv.amount_paid) },
                  { label: review.credits, value: money(inv.credit_total) },
                ].map(({ label, value }) => (
                  <div key={label} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                    <dt className="text-muted">{label}</dt>
                    <dd className="tabular font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <p
                className={
                  settlement === "mismatch"
                    ? "border-t border-border pt-3 text-sm font-medium text-danger"
                    : "border-t border-border pt-3 text-xs text-muted"
                }
              >
                {review[settlement]}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={manage ? detail.actions : review.delivery} />
            <CardBody className="space-y-4">
              <p className="text-sm text-muted">{inv.status === "draft" ? review.notIssued : review.manual}</p>
              {manage ? (
                <InvoiceActions
                  invoiceId={inv.id}
                  status={inv.status}
                  balance={Number(inv.balance_due)}
                  currency={inv.currency}
                  total={Number(inv.total)}
                  paid={Number(inv.amount_paid)}
                  organization={orgName}
                  invoiceNumber={inv.invoice_number}
                  issueDate={inv.issue_date}
                  dueDate={inv.due_date}
                />
              ) : null}
            </CardBody>
          </Card>
        </div>
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader title={c.paymentCreditHistory} />
          <ul className="divide-y divide-border text-sm">
            {(payments ?? []).length === 0 && (credits ?? []).length === 0 ? (
              <li className="px-5 py-4 text-center text-muted">{c.noPaymentHistory}</li>
            ) : null}
            {(payments ?? []).map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-5 py-3">
                <span>
                  {review.payment} · {formatDate(p.paid_on, locale)} · {c[p.method as "bank_transfer"] ?? p.method}
                  {p.reference ? ` · ${p.reference}` : ""}
                </span>
                <span className="tabular">{money(p.amount)}</span>
              </li>
            ))}
            {(credits ?? []).map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-5 py-3">
                <span>
                  {review.credit} · {formatDate(c.created_at, locale)} · {c.reason}
                </span>
                <span className="tabular">{money(c.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {inv.issued_at && inv.status !== "draft" ? (
        <InvoiceTransferReferencePanel
          organization={inv.organization_id}
          invoice={inv.id}
          locale={locale}
          platform
          canManage={manage}
        />
      ) : null}
    </>
  );
}
