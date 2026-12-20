import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { OptimusCommercialHeader as PageHeader } from "@/features/platform/optimus-commercial-ui";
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
          area="billing"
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
        area="billing"
        title={inv.invoice_number}
        description={orgName}
        breadcrumbs={[{ label: tn("billing"), href: "/admin/billing" }, { label: inv.invoice_number }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {manage && inv.status === "draft" ? (
              <Link href={path + "?view=edit"} className={buttonClass()}>
                {c.editDraft}
              </Link>
            ) : null}
            <a href={"/api/invoices/" + inv.id + "/pdf?locale=" + locale} className={buttonClass("outline")}>
              <Download />
              {inv.status === "draft" ? c.pdfPreview : c.pdf}
            </a>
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
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0">
          <div
            className="max-w-full overflow-x-auto focus-visible:outline"
            role="region"
            aria-label={tq("lineItems")}
            tabIndex={0}
          >
            <table className="w-full text-sm">
              <thead className="bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 text-start font-medium">
                    {tq("item")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-end font-medium">
                    {tq("quantity")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-end font-medium">
                    {tq("unitPrice")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-end font-medium">
                    {ui.discountAmount}
                  </th>
                  <th scope="col" className="px-4 py-2 text-end font-medium">
                    {tq("tax")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-end font-medium">
                    {tq("lineTotal")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(items ?? []).map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2">{i.description}</td>
                    <td className="tabular px-4 py-2 text-end">{Number(i.quantity)}</td>
                    <td className="tabular px-4 py-2 text-end">{money(i.unit_price)}</td>
                    <td className="tabular px-4 py-2 text-end">{money(i.discount_amount)}</td>
                    <td className="tabular px-4 py-2 text-end">{Number(i.tax_rate)}%</td>
                    <td className="tabular px-4 py-2 text-end">{money(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CardBody>
            <dl className="ms-auto max-w-xs space-y-1 text-sm">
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
              <div className="flex justify-between font-semibold">
                <dt>{tq("grandTotal")}</dt>
                <dd className="tabular">{money(inv.total)}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={tc("details")} />
            <CardBody className="space-y-4">
              <DescriptionList
                columns={1}
                items={[
                  {
                    label: tc("status"),
                    value: (
                      <StatusBadge
                        status={inv.status}
                        label={t(`invoiceStatus.${inv.status}` as "invoiceStatus.paid")}
                      />
                    ),
                  },
                  {
                    label: t("organization"),
                    value: (
                      <Link
                        href={`/admin/organizations/${inv.organization_id}?tab=billing`}
                        className="hover:underline"
                      >
                        {orgName}
                      </Link>
                    ),
                  },
                  { label: tq("issueDate"), value: formatDate(inv.issue_date, locale) },
                  { label: t("dueDate"), value: formatDate(inv.due_date, locale) },
                  { label: review.delivery, value: inv.status === "draft" ? review.notIssued : review.manual },
                ]}
              />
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
          <Card>
            <CardHeader title={review.settlement} />
            <CardBody className="space-y-3">
              <DescriptionList
                columns={1}
                items={[
                  { label: review.total, value: money(inv.total) },
                  { label: review.payments, value: money(inv.amount_paid) },
                  { label: review.credits, value: money(inv.credit_total) },
                  { label: review.outstanding, value: inv.status === "void" ? review.void : money(inv.balance_due) },
                ]}
              />
              <p className={settlement === "mismatch" ? "text-sm font-medium text-danger" : "text-xs text-muted"}>
                {review[settlement]}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={c.paymentCreditHistory} />
            <ul className="divide-y divide-border text-sm">
              {(payments ?? []).length === 0 && (credits ?? []).length === 0 ? (
                <li className="px-5 py-4 text-center text-muted">{c.noPaymentHistory}</li>
              ) : null}
              {(payments ?? []).map((p) => (
                <li key={p.id} className="flex justify-between px-5 py-2">
                  <span>
                    {review.payment} · {formatDate(p.paid_on, locale)} · {c[p.method as "bank_transfer"] ?? p.method}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </span>
                  <span className="tabular">{money(p.amount)}</span>
                </li>
              ))}
              {(credits ?? []).map((c) => (
                <li key={c.id} className="flex justify-between px-5 py-2">
                  <span>
                    {review.credit} · {formatDate(c.created_at, locale)} · {c.reason}
                  </span>
                  <span className="tabular">{money(c.amount)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
