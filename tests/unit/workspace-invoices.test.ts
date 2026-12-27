import { describe, expect, it } from "vitest";
import { invoicePdfScope, workspaceInvoiceFilters } from "@/features/billing/workspace-invoices-model";
describe("workspace invoices", () => {
  it("never lets ordinary workspace or explicit workspace requests enter platform PDF mode", () => {
    expect(invoicePdfScope(false, false, "org")).toEqual({ kind: "workspace", organizationId: "org" });
    expect(invoicePdfScope(true, true, "org")).toEqual({ kind: "workspace", organizationId: "org" });
    expect(invoicePdfScope(false, false, null)).toBeNull();
    expect(invoicePdfScope(true, true, null)).toBeNull();
    expect(invoicePdfScope(true, false, null)).toEqual({ kind: "platform" });
  });
  it("guards invoice ids, issued statuses, and date filters", () => {
    expect(
      workspaceInvoiceFilters({ status: "draft", invoice: "wrong", from: "2027-02-01", to: "2027-01-01" }),
    ).toMatchObject({ status: undefined, invalidDate: true, invalidInvoice: true });
    expect(workspaceInvoiceFilters({ status: "paid", from: "2027-01-01", to: "2027-01-01" })).toMatchObject({
      status: "paid",
      invalidDate: false,
      invalidInvoice: false,
    });
  });
});
