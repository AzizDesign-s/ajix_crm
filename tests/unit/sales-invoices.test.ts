import { describe, expect, it } from "vitest";
import {
  addDays,
  salesInvoiceSchema,
  salesInvoiceSettings,
  salesInvoiceState,
  salesPaymentSchema,
  workspaceToday,
} from "@/features/sales-invoices/model";
import { hasActionMessage } from "@/lib/action-messages";

const line = {
  product_id: null,
  item_type: "service",
  name: "Setup",
  description: "",
  quantity: "1",
  unit: "unit",
  unit_price: "100",
  discount_percent: "0",
  tax_rate: "5",
  tax_category: "standard",
};
const invoice = {
  title: "Office setup",
  currency: "AED",
  company_id: "",
  contact_id: "",
  deal_id: "",
  issue_date: "2026-03-01",
  due_date: "2026-03-31",
  terms: "",
  customer_notes: "",
  payment_details: "",
  items: [line],
};

describe("customer invoices", () => {
  it("shows an unpaid invoice as overdue only after its due date", () => {
    expect(salesInvoiceState("issued", "2026-03-31", "2026-03-31")).toBe("issued");
    expect(salesInvoiceState("issued", "2026-03-31", "2026-04-01")).toBe("overdue");
    expect(salesInvoiceState("partially_paid", "2026-03-31", "2026-04-01")).toBe("overdue");
    for (const status of ["draft", "paid", "void"])
      expect(salesInvoiceState(status, "2026-03-31", "2026-04-01")).toBe(status);
  });

  it("uses the workspace's own day", () => {
    const late = new Date("2026-03-31T21:30:00Z");
    expect(workspaceToday("Asia/Dubai", late)).toBe("2026-04-01");
    expect(workspaceToday("Etc/UTC", late)).toBe("2026-03-31");
    expect(addDays("2026-02-20", 30)).toBe("2026-03-22");
  });

  it("refuses a due date before the invoice date and an invoice without lines", () => {
    expect(salesInvoiceSchema.safeParse(invoice).success).toBe(true);
    expect(salesInvoiceSchema.safeParse({ ...invoice, due_date: "2026-02-01" }).success).toBe(false);
    expect(salesInvoiceSchema.safeParse({ ...invoice, items: [] }).success).toBe(false);
  });

  it("accepts only a positive payment with at most two decimals", () => {
    const payment = {
      amount: "10.55",
      method: "cash",
      paid_on: "2026-03-05",
      reference: "",
      notes: "",
      request_id: "6f1d2c34-8a5b-4c6d-9e7f-0a1b2c3d4e5f",
    };
    expect(salesPaymentSchema.safeParse(payment).success).toBe(true);
    for (const amount of ["0", "-1", "1.005", ""])
      expect(salesPaymentSchema.safeParse({ ...payment, amount }).success).toBe(false);
    expect(salesPaymentSchema.safeParse({ ...payment, method: "crypto" }).success).toBe(false);
  });

  it("falls back to plain settings and invents no bank details", () => {
    expect(salesInvoiceSettings(null)).toEqual({ prefix: "INV", due_days: 30, terms: "", payment_details: "" });
    expect(salesInvoiceSettings({ due_days: 900 }).due_days).toBe(30);
  });

  it("has Arabic wording for the rules people meet", () => {
    for (const text of [
      "The payment is more than the amount still due.",
      "Remove the recorded payments before cancelling this invoice.",
      "Choose the customer before issuing the invoice.",
      "This quotation already has an invoice.",
    ])
      expect(hasActionMessage(text)).toBe(true);
  });
});
