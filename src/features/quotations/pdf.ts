import "server-only";
import sharp from "sharp";
import { quotationLogoPath, quotationPdfFilename, quotationContentVisible, quotationPdfDate } from "./pdf-model";
import { designAccents, quotationDesign } from "./document-settings-model";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { getTranslations } from "next-intl/server";
import { renderPdf } from "@/lib/pdf/document";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";

/** Loads a quotation version (RLS-scoped) and renders it as a bilingual-capable PDF. */
export async function buildQuotationPdf(
  ctx: WorkspaceContext,
  quotationId: string,
  locale: "en" | "ar",
  versionId?: string,
) {
  if (!quotationContentVisible(ctx)) return null;
  const organizationId = ctx.organization.id;
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select(
      "id, quote_number, title, currency, current_version_id, internal_status, organization_id, contacts(full_name), companies(name)",
    )
    .eq("id", quotationId)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!q) return null;
  const vId = versionId ?? q.current_version_id;
  if (!vId) return null;
  const [{ data: version }, { data: items, error: itemsError }, { data: org }, { data: settings }] = await Promise.all([
    supabase
      .from("quotation_versions")
      .select("version_no,status,issue_date,valid_until,customer_notes,terms,subtotal,discount_total,tax_total,total")
      .eq("organization_id", organizationId)
      .eq("id", vId)
      .eq("quotation_id", q.id)
      .maybeSingle(),
    supabase
      .from("quotation_items")
      .select("name,description,quantity,unit,unit_price,discount_percent,tax_category,tax_rate,line_total")
      .eq("organization_id", organizationId)
      .eq("version_id", vId)
      .order("sort_order"),
    supabase
      .from("organizations")
      .select("name, address, city, country, tax_registration_number, contact_email, contact_phone, website")
      .eq("id", q.organization_id)
      .maybeSingle(),
    supabase
      .from("organization_settings")
      .select("tax_settings, quotation_settings")
      .eq("organization_id", q.organization_id)
      .maybeSingle(),
  ]);
  if (!version || !org) return null;
  if (itemsError || !items) throw new Error("Quotation items unavailable");

  const t = await getTranslations({ locale, namespace: "quotations" });
  const tc = await getTranslations({ locale, namespace: "common" });
  const design = quotationDesign((settings?.quotation_settings as { design?: unknown } | null)?.design);
  const footerNote = locale === "ar" ? design.footer_ar : design.footer;
  const taxLabel = (settings?.tax_settings as { tax_label?: string } | null)?.tax_label ?? t("taxTotal");
  const money = (v: number | string) => formatCurrency(v, q.currency, locale);
  const contact =
    fieldAccess(ctx, "contact", "full_name") === "hidden"
      ? null
      : (q.contacts as unknown as { full_name: string } | null);
  const company =
    fieldAccess(ctx, "company", "name") === "hidden" ? null : (q.companies as unknown as { name: string } | null);
  const copy = await getTranslations({ locale, namespace: "quotationDocument" });
  const logoPath = quotationLogoPath(organizationId, ctx.organization.branding?.logo_path);
  let logo: Buffer | undefined;
  if (logoPath && design.logo) {
    try {
      const image = await supabase.storage.from("org-branding").download(logoPath);
      if (image.data && image.data.size <= 2 * 1024 * 1024) {
        logo = await sharp(Buffer.from(await image.data.arrayBuffer()), { limitInputPixels: 4_194_304 })
          .resize({ width: 256, height: 256, fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
      }
    } catch {
      /* Organization name remains the issuer when its logo is unavailable. */
    }
  }
  const buffer = await renderPdf(
    {
      locale,
      treatment: "quotation",
      accent: designAccents[design.accent],
      hideDiscount: !design.discount,
      signature: design.signature
        ? { title: copy("acceptance"), fields: [copy("signName"), copy("signature"), copy("signDate")] }
        : undefined,
      title: t("documentTitle"),
      number: `${q.quote_number} · ${t("version", { version: version.version_no })}`,
      status:
        version.status === "approved"
          ? undefined
          : version.status === "superseded"
            ? copy("superseded")
            : t(`internal.${version.status}` as "internal.draft"),
      issuer: {
        name: org.name,
        lines: [
          [org.address, org.city, org.country].filter(Boolean).join(", "),
          org.tax_registration_number && design.tax_number ? `TRN: ${org.tax_registration_number}` : "",
          [org.contact_email, org.contact_phone].filter(Boolean).join(" · "),
          org.website ?? "",
        ].filter(Boolean),
      },
      recipient: {
        label: tc("company"),
        name: company?.name ?? contact?.full_name ?? "—",
        lines: company && contact ? [contact.full_name] : [],
      },
      meta: [
        { label: t("issueDate"), value: quotationPdfDate(version.issue_date, locale) },
        { label: t("validUntil"), value: quotationPdfDate(version.valid_until, locale) },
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
      footer: [org.name, q.quote_number, footerNote].filter(Boolean).join(" · "),
    },
    logo,
  );
  return { buffer, fileName: quotationPdfFilename(q.quote_number, version.version_no), quote: q, version, contact };
}
