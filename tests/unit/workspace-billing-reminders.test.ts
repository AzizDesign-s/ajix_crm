import { describe, expect, it } from "vitest";
import { billingReminderRows, reminderDate } from "@/features/billing/workspace-billing-reminders-model";
const invoice = {
  invoice_number: "QA-001",
  status: "issued",
  due_date: "2026-12-25",
  currency: "AED",
  balance_due: "12.25",
};
describe("billing payment reminders", () => {
  it("uses the same UAE civil date as platform invoice aging", () => {
    expect(reminderDate(new Date("2026-12-24T20:01:00Z"))).toBe("2026-12-25");
  });
  it("includes only outstanding issued and due within seven days or overdue invoices, with no mixed currency total", () => {
    const rows = billingReminderRows(
      [
        invoice,
        { ...invoice, invoice_number: "QA-002", status: "partially_paid", due_date: "2026-12-24", currency: "USD" },
        { ...invoice, invoice_number: "QA-003", status: "paid" },
        { ...invoice, invoice_number: "QA-004", status: "void" },
        { ...invoice, invoice_number: "QA-005", balance_due: 0 },
        { ...invoice, invoice_number: "QA-006", due_date: "2027-01-02" },
        { ...invoice, invoice_number: "QA-007", due_date: "2027-01-01" },
      ],
      "2026-12-25",
    );
    expect(
      rows?.map(({ invoice_number, overdue, upcoming, currency }) => ({ invoice_number, overdue, upcoming, currency })),
    ).toEqual([
      { invoice_number: "QA-002", overdue: true, upcoming: false, currency: "USD" },
      { invoice_number: "QA-001", overdue: false, upcoming: false, currency: "AED" },
      { invoice_number: "QA-007", overdue: false, upcoming: true, currency: "AED" },
    ]);
  });
  it("distinguishes empty data from invalid data", () => {
    expect(billingReminderRows([], "2026-12-25")).toEqual([]);
    expect(billingReminderRows([{ ...invoice, balance_due: "unknown" }], "2026-12-25")).toBeNull();
  });
});
