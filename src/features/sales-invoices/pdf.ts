import "server-only";
import { getTranslations } from "next-intl/server";
import sharp from "sharp";
import type { InvoiceDesign } from "@/features/billing/invoice-design-model";
import { quotationLogoPath, quotationPdfDate, quotationPdfFilename } from "@/features/quotations/pdf-model";
import { renderPdf } from "@/lib/pdf/document";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { salesInvoiceParties } from "./model";

/** Row security decides who can load the invoice. Null means it is not there for this person. */
export async function buildSalesInvoicePdf(
  ctx: WorkspaceContext,
  id: string,
  locale: "en" | "ar",
  design: InvoiceDesign,
) {
  const db = await createClient();
  const org = ctx.organization.id;
  const { data: inv, error } = await db
    .from("sales_invoices")
    .select(
      "id,invoice_number,title,status,currency,issue_date,due_date,subtotal,discount_total,tax_total,total,amount_paid,balance_due,terms,customer_notes,payment_details",
    )
    .eq("organization_id", org)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Unable to load invoice");
  if (!inv) return null;
  const [items, people, settings] = await Promise.all([
    db
      .from("sales_invoice_items")
      .select("name,description,quantity,unit,unit_price,discount_percent,tax_rate,tax_category,line_total")
      .eq("organization_id", org)
      .eq("invoice_id", id)
      .order("sort_order"),
    db.rpc("sales_invoice_parties", { p_invoice: id }),
    db.from("organization_settings").select("tax_settings").eq("organization_id", org).maybeSingle(),
  ]);
  const parties = salesInvoiceParties.safeParse(people.data);
  if (items.error || people.error || !items.data.length || !parties.success) throw new Error("Incomplete invoice");
  const { issuer, customer } = parties.data;
  const [t, tq, tc] = await Promise.all([
    getTranslations({ locale, namespace: "salesInvoices" }),
    getTranslations({ locale, namespace: "quotations" }),
    getTranslations({ locale, namespace: "common" }),
  ]);
  const taxLabel = (settings.data?.tax_settings as { tax_label?: string } | null)?.tax_label ?? tq("taxTotal");
  const money = (value: number | string) => formatCurrency(value, inv.currency, locale);
  const logoPath = quotationLogoPath(org, ctx.organization.branding?.logo_path);
  let logo: Buffer | undefined;
  if (logoPath) {
    try {
      const image = await db.storage.from("org-branding").download(logoPath);
      if (image.data && image.data.size <= 2 * 1024 * 1024)
        logo = await sharp(Buffer.from(await image.data.arrayBuffer()), { limitInputPixels: 4_194_304 })
          .resize({ width: 256, height: 256, fit: "inside", withoutEnlargement: true })
          .png()
          .toBuffer();
    } catch {
      /* The organization's name is enough when its logo is unavailable. */
    }
  }
  const number = inv.invoice_number ?? t("states.draft");
  const paid = Number(inv.amount_paid);
  const buffer = await renderPdf(
    {
      locale,
      treatment: "invoice",
      design,
      title: t("documentTitle"),
      number,
      status:
        inv.status === "draft" || inv.status === "void"
          ? t(`states.${inv.status}`)
          : inv.status === "paid"
            ? t("states.paid")
            : undefined,
      issuer: {
        name: issuer.name ?? ctx.organization.name,
        lines: [
          issuer.address ?? "",
          issuer.trn ? `TRN: ${issuer.trn}` : "",
          [issuer.email, issuer.phone].filter(Boolean).join(" · "),
          issuer.website ?? "",
        ].filter(Boolean),
      },
      recipient: {
        label: t("billTo"),
        name: customer?.name ?? "—",
        lines: [
          customer?.contact ?? "",
          customer?.address ?? "",
          customer?.trn ? `TRN: ${customer.trn}` : "",
          customer?.email ?? "",
        ].filter(Boolean),
      },
      meta: [
        { label: t("issueDate"), value: quotationPdfDate(inv.issue_date, locale) },
        { label: t("dueDate"), value: quotationPdfDate(inv.due_date, locale) },
        { label: tc("currency"), value: inv.currency },
      ],
      headers: {
        item: tq("item"),
        qty: tq("quantity"),
        unitPrice: tq("unitPrice"),
        discount: tq("discount"),
        tax: tq("tax"),
        total: tq("lineTotal"),
      },
      lines: items.data.map((i) => ({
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
        { label: tq("subtotal"), value: money(inv.subtotal) },
        ...(Number(inv.discount_total)
          ? [{ label: tq("discountTotal"), value: `− ${money(inv.discount_total)}` }]
          : []),
        { label: taxLabel, value: money(inv.tax_total) },
        { label: tq("grandTotal"), value: money(inv.total), strong: true },
        ...(paid
          ? [
              { label: t("paid"), value: `− ${money(inv.amount_paid)}` },
              { label: t("balance"), value: money(inv.balance_due), strong: true },
            ]
          : []),
      ],
      sections: [
        { title: t("paymentDetails"), body: inv.payment_details ?? "" },
        { title: tq("customerNotes"), body: inv.customer_notes ?? "" },
        { title: tq("terms"), body: inv.terms ?? "" },
      ],
      footer: [issuer.name ?? ctx.organization.name, inv.invoice_number].filter(Boolean).join(" · "),
    },
    logo,
  );
  return {
    buffer,
    fileName: quotationPdfFilename(inv.invoice_number ?? "invoice-draft", 1).replace(/-v1\.pdf$/, ".pdf"),
  };
}
