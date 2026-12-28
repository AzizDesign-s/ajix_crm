import "server-only";
import { getTranslations } from "next-intl/server";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { renderPdf } from "@/lib/pdf/document";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

import type { InvoiceDesign } from "./invoice-design-model";
import type { InvoicePdfScope } from "./workspace-invoices-model";

/**
 * Renders a subscription invoice. The invoice is loaded with the caller's
 * RLS-scoped client (platform billing staff, or a customer admin for
 * non-draft invoices); only the public issuer identity is read with the
 * service role, after access has been proven.
 */
export async function buildInvoicePdf(
  invoiceId: string,
  locale: "en" | "ar",
  scope: InvoicePdfScope,
  design: InvoiceDesign,
) {
  const supabase = await createClient();
  let invoice = supabase
    .from("billing_invoices")
    .select(
      "id,organization_id,invoice_number,status,currency,issue_date,due_date,subtotal,discount_total,tax_total,total,amount_paid,credit_total,balance_due",
    )
    .eq("id", invoiceId);
  if (scope.kind === "workspace")
    invoice = invoice.eq("organization_id", scope.organizationId).neq("status", "draft").not("issued_at", "is", null);
  const { data: inv, error: invoiceError } = await invoice.maybeSingle();
  if (invoiceError) throw new Error("Unable to load invoice");
  if (!inv) return null;
  const note =
    scope.kind === "platform"
      ? await supabase.from("billing_invoices").select("notes").eq("id", inv.id).maybeSingle()
      : null;
  if (note?.error) throw new Error("Unable to load invoice notes");
  const [{ data: items, error: itemsError }, { data: org, error: orgError }] = await Promise.all([
    supabase
      .from("billing_invoice_items")
      .select("description,quantity,unit_price,discount_amount,tax_rate,line_total")
      .eq("invoice_id", inv.id)
      .order("sort_order"),
    supabase
      .from("organizations")
      .select("name, address, city, country, tax_registration_number, contact_email")
      .eq("id", inv.organization_id)
      .maybeSingle(),
  ]);
  if (itemsError || orgError || !items?.length || !org) throw new Error("Incomplete invoice data");
  const { data: identity } = await createAdminClient()
    .from("platform_settings")
    .select("value")
    .eq("key", "identity")
    .maybeSingle();
  const issuer = (identity?.value ?? {}) as {
    name?: string;
    company?: string;
    website?: string;
    support_email?: string;
    trn?: string;
  };
  const t = await getTranslations({ locale, namespace: "admin" });
  const tq = await getTranslations({ locale, namespace: "quotations" });
  const tc = await getTranslations({ locale, namespace: "common" });
  const ui = commercialCopy(locale);
  const money = (v: number | string) => formatCurrency(v, inv.currency, locale);
  const buffer = await renderPdf({
    locale,
    treatment: "invoice",
    design,
    title: t("invoiceTitle"),
    number: inv.invoice_number,
    status:
      inv.status === "draft" || inv.status === "void"
        ? t(`invoiceStatus.${inv.status}` as "invoiceStatus.draft")
        : undefined,
    issuer: {
      name: issuer.company ?? issuer.name ?? "AJIX Technologies",
      lines: [issuer.website ?? "", issuer.support_email ?? "", issuer.trn ? `TRN: ${issuer.trn}` : ""].filter(Boolean),
    },
    recipient: {
      label: t("organization"),
      name: org?.name ?? "—",
      lines: [
        [org?.address, org?.city, org?.country].filter(Boolean).join(", "),
        org?.tax_registration_number ? `TRN: ${org.tax_registration_number}` : "",
        org?.contact_email ?? "",
      ].filter(Boolean),
    },
    meta: [
      { label: tq("issueDate"), value: formatDate(inv.issue_date, locale) },
      { label: t("dueDate"), value: formatDate(inv.due_date, locale) },
      { label: tc("currency"), value: inv.currency },
    ],
    headers: {
      item: tq("item"),
      qty: tq("quantity"),
      unitPrice: tq("unitPrice"),
      discount: ui.discountAmount,
      tax: tq("tax"),
      total: tq("lineTotal"),
    },
    lines: (items ?? []).map((i) => ({
      name: i.description,
      quantity: String(Number(i.quantity)),
      unit: "",
      unitPrice: money(i.unit_price),
      discount: Number(i.discount_amount) ? money(i.discount_amount) : "—",
      tax: `${Number(i.tax_rate)}%`,
      total: money(i.line_total),
    })),
    totals: [
      { label: tq("subtotal"), value: money(inv.subtotal) },
      ...(Number(inv.discount_total) ? [{ label: tq("discountTotal"), value: `− ${money(inv.discount_total)}` }] : []),
      { label: tq("taxTotal"), value: money(inv.tax_total) },
      { label: tq("grandTotal"), value: money(inv.total), strong: true },
      ...(Number(inv.amount_paid) ? [{ label: t("collected"), value: `− ${money(inv.amount_paid)}` }] : []),
      ...(Number(inv.credit_total) ? [{ label: ui.creditsApplied, value: `− ${money(inv.credit_total)}` }] : []),
      { label: t("balanceDue"), value: money(inv.balance_due), strong: true },
    ],
    sections: note?.data?.notes ? [{ title: tc("notes"), body: note.data.notes }] : [],
    footer: `${issuer.company ?? issuer.name ?? "AJIX Technologies"} · ${inv.invoice_number}`,
  });
  return { buffer, fileName: `${inv.invoice_number}.pdf` };
}
