import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { DescriptionList, PageHeader } from "@/components/ui/page-header";
import { InvoiceDesignPicker } from "@/features/billing/invoice-design-picker";
import { memberNameMap } from "@/features/crm/lookups";
import { OptimusCommercialDetail } from "@/features/platform/optimus-commercial-ui";
import { LinesView } from "@/features/quotations/lines-view";
import { quotationContentVisible } from "@/features/quotations/pdf-model";
import { RecordSummary } from "@/features/records/record-summary";
import { RemovePayment, SalesInvoiceActions } from "@/features/sales-invoices/detail-actions";
import {
  salesInvoiceParties,
  salesInvoiceRights,
  salesInvoiceState,
  workspaceToday,
} from "@/features/sales-invoices/model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const text = "text-sm whitespace-pre-wrap wrap-anywhere";

export async function generateMetadata() {
  const t = await getTranslations("salesInvoices");
  return { title: t("title") };
}

export default async function InvoicePage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("quotations.read");
  if (!quotationContentVisible(ctx)) notFound();
  const [t, tq, tc, tn, db] = await Promise.all([
    getTranslations("salesInvoices"),
    getTranslations("quotations"),
    getTranslations("common"),
    getTranslations("nav"),
    createClient(),
  ]);
  const org = ctx.organization.id;
  const { data: inv } = await db
    .from("sales_invoices")
    .select(
      "id,invoice_number,title,status,currency,quotation_id,company_id,contact_id,issue_date,due_date,subtotal,discount_total,tax_total,total,amount_paid,balance_due,terms,customer_notes,payment_details,owner_id,issued_by,issued_at,voided_at,void_reason,quotations(id,quote_number),deals(id,name)",
    )
    .eq("organization_id", org)
    .eq("id", id)
    .maybeSingle();
  if (!inv) notFound();
  const [items, payments, people, allowed, names] = await Promise.all([
    db.from("sales_invoice_items").select("*").eq("organization_id", org).eq("invoice_id", id).order("sort_order"),
    db
      .from("sales_payments")
      .select("id,amount,method,reference,notes,paid_on,recorded_by,removed_at,removed_reason,created_at")
      .eq("organization_id", org)
      .eq("invoice_id", id)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false }),
    db.rpc("sales_invoice_parties", { p_invoice: id }),
    db.rpc("sales_invoice_rights", { p_invoice: id }),
    memberNameMap(org),
  ]);
  const rights = salesInvoiceRights.safeParse(allowed.data).data ?? {
    edit: false,
    issue: false,
    pay: false,
    correct: false,
  };
  const customer = salesInvoiceParties.safeParse(people.data).data?.customer ?? null;
  const today = workspaceToday(ctx.organization.timezone);
  const state = salesInvoiceState(inv.status, inv.due_date, today);
  const money = (value: number | string) => formatCurrency(value, inv.currency, locale);
  const quotation = inv.quotations as unknown as { id: string; quote_number: string } | null;
  const deal = inv.deals as unknown as { id: string; name: string } | null;
  const name = inv.invoice_number ?? t("states.draft");
  const owed = inv.status === "issued" || inv.status === "partially_paid";
  const link = (href: string, label: string) => (
    <Link href={href} className="text-primary hover:underline">
      <bdi>{label}</bdi>
    </Link>
  );
  return (
    <>
      <PageHeader
        stack
        breadcrumbs={[{ label: t("title"), href: "/app/invoices" }, { label: name }]}
        title={`${name} · ${inv.title}`}
        meta={<StatusBadge status={state} label={t(`states.${state}`)} />}
        actions={
          <>
            {(["en", "ar"] as const).map((language) => (
              <InvoiceDesignPicker
                key={language}
                href={`/api/sales-invoices/${id}/pdf?locale=${language}`}
                label={`${t("downloadPdf")} ${language === "ar" ? "العربية" : "English"}`}
                number={name}
              />
            ))}
            <SalesInvoiceActions
              id={id}
              status={inv.status}
              rights={rights}
              balance={Number(inv.balance_due).toFixed(2)}
              balanceLabel={money(inv.balance_due)}
              today={today}
              paid={Number(inv.amount_paid) > 0}
            />
          </>
        }
      />
      <RecordSummary
        id={id}
        name={customer?.name ?? name}
        owner={inv.owner_id ? (names.get(inv.owner_id) ?? "—") : null}
        canEdit={false}
        items={[
          { label: t("total"), value: money(inv.total) },
          { label: t("paid"), value: money(inv.amount_paid) },
          { label: t("balance"), value: owed ? money(inv.balance_due) : "—" },
          { label: t("dueDate"), value: formatDate(inv.due_date, locale) },
        ]}
      />
      {inv.status === "draft" ? (
        <Alert tone="info" className="mb-4">
          {t("draftNote")} {!rights.issue && canWrite(ctx, "quotations.send") ? t("needsManager") : null}
        </Alert>
      ) : state === "overdue" ? (
        <Alert tone="warning" className="mb-4">
          {t("overdueNote", { date: formatDate(inv.due_date, locale), balance: money(inv.balance_due) })}
        </Alert>
      ) : inv.status === "void" ? (
        <Alert tone="warning" className="mb-4">
          {t("voidNote", {
            date: formatDateTime(inv.voided_at, locale, ctx.organization.timezone),
            reason: inv.void_reason ?? "—",
          })}
        </Alert>
      ) : null}
      <OptimusCommercialDetail>
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={tq("lineItems")} />
            {items.error ? (
              <ErrorState title={t("loadError")} />
            ) : (
              <LinesView
                items={items.data}
                currency={inv.currency}
                locale={locale}
                totals={{
                  subtotal: inv.subtotal,
                  discount: inv.discount_total,
                  tax: inv.tax_total,
                  total: inv.total,
                }}
                after={
                  Number(inv.amount_paid)
                    ? [
                        { label: t("paid"), value: `− ${money(inv.amount_paid)}` },
                        { label: t("balance"), value: money(inv.balance_due), strong: true },
                      ]
                    : undefined
                }
              />
            )}
          </Card>
          {inv.status !== "draft" ? (
            <Card>
              <CardHeader title={t("payments")} />
              {payments.error ? (
                <ErrorState title={t("loadError")} />
              ) : !payments.data.length ? (
                <EmptyState
                  compact
                  className="px-5 py-4"
                  title={owed && !rights.pay ? `${t("noPayments")}. ${t("askManager")}` : t("noPayments")}
                />
              ) : (
                <ul className="divide-y divide-border">
                  {payments.data.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <p className={cn("tabular font-semibold", p.removed_at && "text-muted line-through")}>
                          {money(p.amount)}
                        </p>
                        <p className="text-13 text-muted">
                          {[
                            formatDate(p.paid_on, locale),
                            t(`methods.${p.method}` as "methods.cash"),
                            p.recorded_by ? names.get(p.recorded_by) : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {p.reference || p.notes ? (
                          <p className="text-13 wrap-anywhere text-muted">
                            <bdi>{[p.reference, p.notes].filter(Boolean).join(" · ")}</bdi>
                          </p>
                        ) : null}
                        {p.removed_at ? (
                          <p className="text-13 text-danger">{t("removedNote", { reason: p.removed_reason ?? "—" })}</p>
                        ) : null}
                      </div>
                      {!p.removed_at && rights.correct ? <RemovePayment id={p.id} label={money(p.amount)} /> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
          {inv.payment_details || inv.customer_notes || inv.terms ? (
            <Card>
              <CardBody className="grid gap-6 sm:grid-cols-2">
                {(
                  [
                    [t("paymentDetails"), inv.payment_details],
                    [tq("customerNotes"), inv.customer_notes],
                    [tq("terms"), inv.terms],
                  ] as const
                ).map(([label, body]) =>
                  body ? (
                    <div key={label} className="min-w-0">
                      <h3 className="mb-1 text-xs font-semibold text-muted">{label}</h3>
                      <p className={text}>{body}</p>
                    </div>
                  ) : null,
                )}
              </CardBody>
            </Card>
          ) : null}
        </div>
        <aside className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t("billTo")} />
            <CardBody className={text}>
              {customer?.name ? (
                <>
                  <p className="font-medium">
                    {inv.company_id
                      ? link(`/app/companies/${inv.company_id}`, customer.name)
                      : inv.contact_id
                        ? link(`/app/contacts/${inv.contact_id}`, customer.name)
                        : customer.name}
                  </p>
                  {[customer.contact, customer.address, customer.trn ? `TRN: ${customer.trn}` : null, customer.email]
                    .filter(Boolean)
                    .map((row) => (
                      <p key={row} className="text-muted">
                        <bdi>{row}</bdi>
                      </p>
                    ))}
                </>
              ) : (
                "—"
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={tc("details")} />
            <CardBody>
              <DescriptionList
                columns={1}
                items={[
                  { label: t("issueDate"), value: formatDate(inv.issue_date, locale) },
                  { label: t("dueDate"), value: formatDate(inv.due_date, locale) },
                  {
                    label: t("quotation"),
                    value: quotation ? link(`/app/quotations/${quotation.id}`, quotation.quote_number) : null,
                  },
                  { label: tn("deals"), value: deal ? link(`/app/deals/${deal.id}`, deal.name) : null },
                  { label: tc("owner"), value: inv.owner_id ? names.get(inv.owner_id) : null },
                  ...(inv.issued_by
                    ? [
                        {
                          label: t("issuedBy"),
                          value: `${names.get(inv.issued_by) ?? "—"} · ${formatDateTime(inv.issued_at, locale, ctx.organization.timezone)}`,
                        },
                      ]
                    : []),
                ]}
              />
            </CardBody>
          </Card>
        </aside>
      </OptimusCommercialDetail>
    </>
  );
}
