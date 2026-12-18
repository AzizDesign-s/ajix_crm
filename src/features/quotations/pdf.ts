import "server-only";
import { getTranslations } from "next-intl/server";
import { renderPdf } from "@/lib/pdf/document";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

/** Loads a quotation version (RLS-scoped) and renders it as a bilingual-capable PDF. */
export async function buildQuotationPdf(quotationId: string, locale: "en" | "ar", versionId?: string) {
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select(
      "id, quote_number, title, currency, current_version_id, internal_status, organization_id, contacts(full_name, email, phone), companies(name, tax_registration_number, addresses)",
    )
    .eq("id", quotationId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!q) return null;
  const vId = versionId ?? q.current_version_id;
  const [{ data: version }, { data: items }, { data: org }, { data: settings }] = await Promise.all([
    supabase.from("quotation_versions").select("*").eq("id", vId).eq("quotation_id", q.id).maybeSingle(),
    supabase.from("quotation_items").select("*").eq("version_id", vId).order("sort_order"),
    supabase
      .from("organizations")
      .select("name, address, city, country, tax_registration_number, contact_email, contact_phone, website")
      .eq("id", q.organization_id)
      .maybeSingle(),
    supabase
      .from("organization_settings")
      .select("tax_settings")
      .eq("organization_id", q.organization_id)
      .maybeSingle(),
  ]);
  if (!version || !org) return null;

  const t = await getTranslations({ locale, namespace: "quotations" });
  const tc = await getTranslations({ locale, namespace: "common" });
  const taxLabel = (settings?.tax_settings as { tax_label?: string } | null)?.tax_label ?? t("taxTotal");
  const money = (v: number | string) => formatCurrency(v, q.currency, locale);
  const contact = q.contacts as unknown as { full_name: string; email: string | null; phone: string | null } | null;
  const company = q.companies as unknown as {
    name: string;
    tax_registration_number: string | null;
    addresses: { line1?: string; city?: string }[];
  } | null;
  const addr = company?.addresses?.[0];

  const buffer = await renderPdf({
    locale,
    title: t("title"),
    number: `${q.quote_number} · ${t("version", { version: version.version_no })}`,
    status:
      version.status === "approved"
        ? undefined
        : t(`internal.${version.status === "superseded" ? "draft" : version.status}` as "internal.draft"),
    issuer: {
      name: org.name,
      lines: [
        [org.address, org.city].filter(Boolean).join(", "),
        org.tax_registration_number ? `TRN: ${org.tax_registration_number}` : "",
        [org.contact_email, org.contact_phone].filter(Boolean).join(" · "),
        org.website ?? "",
      ].filter(Boolean),
    },
    recipient: {
      label: tc("company"),
      name: company?.name ?? contact?.full_name ?? "—",
      lines: [
        company && contact ? contact.full_name : "",
        [addr?.line1, addr?.city].filter(Boolean).join(", "),
        company?.tax_registration_number ? `TRN: ${company.tax_registration_number}` : "",
        [contact?.email, contact?.phone].filter(Boolean).join(" · "),
      ].filter(Boolean),
    },
    meta: [
      { label: t("issueDate"), value: formatDate(version.issue_date, locale) },
      { label: t("validUntil"), value: formatDate(version.valid_until, locale) },
      { label: tc("currency"), value: q.currency },
    ],
    headers: {
      item: t("item"),
      qty: t("quantity"),
      unitPrice: t("unitPrice"),
      discount: t("discount"),
      tax: t("tax"),
      total: t("lineTotal"),
    },
    lines: (items ?? []).map((i) => ({
      name: i.name,
      description: i.description,
      quantity: String(Number(i.quantity)),
      unit: i.unit,
      unitPrice: money(i.unit_price),
      discount: Number(i.discount_percent) ? `${Number(i.discount_percent)}%` : "—",
      tax: i.tax_category === "standard" ? `${Number(i.tax_rate)}%` : i.tax_category === "zero_rated" ? "0%" : "—",
      total: money(i.line_total),
    })),
    totals: [
      { label: t("subtotal"), value: money(version.subtotal) },
      ...(Number(version.discount_total)
        ? [{ label: t("discountTotal"), value: `− ${money(version.discount_total)}` }]
        : []),
      { label: taxLabel, value: money(version.tax_total) },
      { label: t("grandTotal"), value: money(version.total), strong: true },
    ],
    sections: [
      { title: t("customerNotes"), body: version.customer_notes ?? "" },
      { title: t("terms"), body: version.terms ?? "" },
    ],
    footer: `${org.name} · ${q.quote_number}`,
  });
  return { buffer, fileName: `${q.quote_number}-v${version.version_no}.pdf`, quote: q, version, contact };
}
