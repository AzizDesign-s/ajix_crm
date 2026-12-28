import { describe, expect, it } from "vitest";
import { invoiceDesigns } from "@/features/billing/invoice-design-model";
import { renderPdf, type PdfDocumentData } from "@/lib/pdf/document";

const invoice = (locale: "en" | "ar", lines: number): PdfDocumentData => {
  const ar = locale === "ar";
  return {
    locale,
    treatment: "invoice",
    title: ar ? "فاتورة" : "Invoice",
    number: "INV-TEST-001",
    status: ar ? "صادرة" : "Issued",
    issuer: { name: "AJIX Test", lines: ["Dubai, UAE", "billing@example.test"] },
    recipient: { label: ar ? "إلى" : "Bill to", name: ar ? "شركة تجريبية" : "Synthetic Company", lines: ["Dubai"] },
    meta: [
      { label: ar ? "التاريخ" : "Issued", value: "2026-01-01" },
      { label: ar ? "الاستحقاق" : "Due", value: "2026-01-15" },
    ],
    headers: ar
      ? { item: "البند", qty: "الكمية", unitPrice: "السعر", discount: "الخصم", tax: "الضريبة", total: "الإجمالي" }
      : { item: "Item", qty: "Qty", unitPrice: "Unit price", discount: "Discount", tax: "Tax", total: "Total" },
    lines: Array.from({ length: lines }, (_, i) => ({
      name: (ar ? "خدمة " : "Service ") + (i + 1),
      description: ar ? "وصف تجريبي" : "Synthetic description",
      quantity: "1",
      unit: "",
      unitPrice: "AED 1,234,567.00",
      discount: "AED 0.00",
      tax: "5%",
      total: "AED 1,296,295.35",
    })),
    totals: [
      { label: ar ? "المجموع" : "Subtotal", value: "AED 1,234,567.00" },
      { label: ar ? "الضريبة" : "VAT", value: "AED 61,728.35" },
      { label: ar ? "المستحق" : "Balance due", value: "AED 1,296,295.35", strong: true },
    ],
    sections: [{ title: ar ? "ملاحظات" : "Notes", body: ar ? "شكرًا" : "Thank you" }],
    footer: "AJIX Test",
  } as PdfDocumentData;
};

describe("invoice designs", () => {
  it.each(invoiceDesigns.flatMap((design) => (["en", "ar"] as const).map((locale) => [design, locale] as const)))(
    "%s renders in %s, short and across pages",
    async (design, locale) => {
      const short = await renderPdf({ ...invoice(locale, 2), design });
      const long = await renderPdf({ ...invoice(locale, 40), design });
      const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length;
      expect(short.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pages(short)).toBe(1);
      expect(pages(long)).toBeGreaterThan(1);
      const { INVOICE_OUT } = process.env;
      if (INVOICE_OUT) {
        const { writeFileSync } = await import("node:fs");
        writeFileSync(`${INVOICE_OUT}/${design}-${locale}.pdf`, short);
        writeFileSync(`${INVOICE_OUT}/${design}-${locale}-long.pdf`, long);
      }
    },
    30_000,
  );
});
