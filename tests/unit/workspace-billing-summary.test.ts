import { describe, expect, it } from "vitest";
import { billingBalanceSummary } from "@/features/billing/workspace-billing-summary-model";
const today = "2026-12-26";
const rows = [
  { status: "issued", due_date: "2026-12-25", currency: "AED", balance_due: "100.10" },
  { status: "partially_paid", due_date: today, currency: "AED", balance_due: 0.2 },
  { status: "overdue", due_date: "2027-01-01", currency: "USD", balance_due: "20.00" },
  { status: "paid", due_date: today, currency: "AED", balance_due: 0 },
  { status: "void", due_date: today, currency: "AED", balance_due: 5 },
];
const counts = { outstanding: 3, overdue: 1, upcoming: 2 };
describe("billing balances", () => {
  it("groups exact outstanding and due-ahead amounts separately by currency without counting paid or void", () => {
    expect(billingBalanceSummary(rows, today, counts)).toEqual({
      counts,
      amounts: {
        outstanding: [
          { currency: "AED", amount: 100.3 },
          { currency: "USD", amount: 20 },
        ],
        overdue: [{ currency: "AED", amount: 100.1 }],
        upcoming: [
          { currency: "AED", amount: 0.2 },
          { currency: "USD", amount: 20 },
        ],
      },
    });
  });
  it("withholds monetary totals for incomplete results and inconsistent counts; never fabricates zero", () => {
    expect(billingBalanceSummary(rows.slice(0, 1), today, counts)).toEqual({ counts, amounts: null });
    expect(billingBalanceSummary(rows, today, { ...counts, upcoming: 3 })).toBeNull();
    expect(billingBalanceSummary(null, today, counts)).toEqual({ counts, amounts: null });
    expect(billingBalanceSummary(rows, today, null)).toBeNull();
  });
  it("restricted summaries only use the bounded authorized subscription rows", () => {
    expect(billingBalanceSummary(rows, today, undefined, true)?.counts).toEqual(counts);
    expect(billingBalanceSummary(Array(26).fill(rows[0]), today, undefined, true)).toBeNull();
    expect(billingBalanceSummary([], today, undefined, true)?.counts).toEqual({
      outstanding: 0,
      overdue: 0,
      upcoming: 0,
    });
  });
});
