import "server-only";
import type { z } from "zod";
import { renderPdf } from "@/lib/pdf/document";
import { formatCurrency, formatDate } from "@/lib/utils";
import { acknowledgmentCopy, type acknowledgmentData } from "./payment-acknowledgment-model";

export async function renderPaymentAcknowledgment(data: z.infer<typeof acknowledgmentData>, locale: "en" | "ar") {
  const c = acknowledgmentCopy(locale);
  const amount = formatCurrency(data.amount, data.currency, locale);
  return renderPdf({
    locale,
    treatment: "invoice",
    title: c.title,
    number: data.invoice_number,
    status: c.status,
    issuer: { name: "AJIX Technologies", lines: [] },
    recipient: { label: c.organization, name: data.organization, lines: [] },
    meta: [
      { label: c.invoice, value: data.invoice_number },
      { label: c.paidOn, value: formatDate(data.paid_on, locale) },
      { label: c.currency, value: data.currency },
    ],
    headers: { item: c.reference, qty: "", unitPrice: "", discount: "", tax: "", total: c.amount },
    lines: [{ name: data.invoice_number, quantity: "", unit: "", unitPrice: "", discount: "", tax: "", total: amount }],
    totals: [{ label: c.amount, value: amount, strong: true }],
    sections: [],
    footer: c.note,
  });
}
