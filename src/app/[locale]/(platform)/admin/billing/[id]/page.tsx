import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList, PageHeader } from "@/components/ui/page-header";
import { InvoiceActions } from "@/features/platform/components";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export default async function InvoiceDetail({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const access = await requirePlatform("billing.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const tq = await getTranslations("quotations");
  const supabase = await createClient();
  const { data: inv } = await supabase
    .from("billing_invoices")
    .select("*, organizations(name)")
    .eq("id", id)
    .maybeSingle();
  if (!inv) notFound();
  const [{ data: items }, { data: payments }, { data: credits }] = await Promise.all([
    supabase.from("billing_invoice_items").select("*").eq("invoice_id", id).order("sort_order"),
    supabase.from("billing_payments").select("*").eq("invoice_id", id).order("paid_on"),
    supabase.from("billing_credit_adjustments").select("*").eq("invoice_id", id).order("created_at"),
  ]);
  const money = (v: number) => formatCurrency(v, inv.currency, locale);
  const orgName = (inv.organizations as unknown as { name: string } | null)?.name ?? "—";
  return (
    <>
      <PageHeader
        title={inv.invoice_number}
        description={orgName}
        breadcrumbs={[{ label: tn("billing"), href: "/admin/billing" }, { label: inv.invoice_number }]}
        actions={
          <a href={`/api/invoices/${inv.id}/pdf?locale=${locale}`} className={buttonClass("outline")}>
            <Download />
            PDF
          </a>
        }
      />
      {inv.void_reason ? (
        <Alert tone="danger" className="mb-4">
          {inv.void_reason}
        </Alert>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <Card>
          <div className="overflow-x-auto">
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
                    {tq("discount")}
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
                <dt className="text-muted">{tq("taxTotal")}</dt>
                <dd className="tabular">{money(inv.tax_total)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>{tq("grandTotal")}</dt>
                <dd className="tabular">{money(inv.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{t("collected")}</dt>
                <dd className="tabular">{money(inv.amount_paid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">{t("addCredit")}</dt>
                <dd className="tabular">{money(inv.credit_total)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>{t("balanceDue")}</dt>
                <dd className="tabular">{money(inv.balance_due)}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
        <div className="space-y-4">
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
                ]}
              />
              {canPlatform(access, "billing.manage") ? (
                <InvoiceActions
                  invoiceId={inv.id}
                  status={inv.status}
                  balance={Number(inv.balance_due)}
                  currency={inv.currency}
                />
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("recordPayment")} />
            <ul className="divide-y divide-border text-sm">
              {(payments ?? []).length === 0 && (credits ?? []).length === 0 ? (
                <li className="px-5 py-4 text-center text-muted">{tc("noData")}</li>
              ) : null}
              {(payments ?? []).map((p) => (
                <li key={p.id} className="flex justify-between px-5 py-2">
                  <span>
                    {formatDate(p.paid_on, locale)} · {p.method}
                    {p.reference ? ` · ${p.reference}` : ""}
                  </span>
                  <span className="tabular">{money(p.amount)}</span>
                </li>
              ))}
              {(credits ?? []).map((c) => (
                <li key={c.id} className="flex justify-between px-5 py-2">
                  <span>
                    {t("addCredit")} · {c.reason}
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
