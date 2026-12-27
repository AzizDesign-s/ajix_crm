import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { acknowledgmentData } from "@/features/billing/payment-acknowledgment-model";
import { renderPaymentAcknowledgment } from "@/features/billing/payment-acknowledgment-pdf";

const sample = {
  organization: "Synthetic Company",
  invoice_number: "INV-QA-22",
  currency: "AED",
  amount: "50.00",
  paid_on: "2026-12-17",
};
describe("payment acknowledgment document", () => {
  it.each(["en", "ar"] as const)("renders a real private-document PDF in %s", async (locale) => {
    const pdf = await renderPaymentAcknowledgment(acknowledgmentData.parse(sample), locale);
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });
  it("rejects unexpected verification fields, invalid dates, and zero payments", () => {
    expect(acknowledgmentData.safeParse({ ...sample, statement_line: "private" }).success).toBe(false);
    expect(acknowledgmentData.safeParse({ ...sample, paid_on: "2026-02-30" }).success).toBe(false);
    expect(acknowledgmentData.safeParse({ ...sample, amount: "0.00" }).success).toBe(false);
  });
});
