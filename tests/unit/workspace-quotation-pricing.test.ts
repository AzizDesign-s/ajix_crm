import { describe, expect, it } from "vitest";
import type { WorkspaceContext } from "@/lib/permissions";
import { quotationPricingEditable, quotationPricingVisible } from "@/features/quotations/pdf-model";
import { reportFieldsAllowed } from "@/features/reports/field-visibility";

type Context = Pick<WorkspaceContext, "role" | "fieldPermissions">;
const role = { is_superuser: false } as WorkspaceContext["role"];
const ctx = (fieldPermissions: Context["fieldPermissions"]): Context => ({ role, fieldPermissions });

describe("quotation financial field access", () => {
  it("enforces grouped and compatible individual hidden rules across raw/PDF and report paths", () => {
    for (const rule of [
      { entity: "quotation", field: "pricing" },
      { entity: "quotation", field: "total" },
      { entity: "quotation", field: "unit_price" },
      { entity: "quotation", field: "discount_percent" },
      { entity: "deal", field: "value" },
      { entity: "product", field: "max_discount_percent" },
    ]) {
      const policy = ctx([{ ...rule, access: "hidden" }]);
      expect(quotationPricingVisible(policy)).toBe(false);
      expect(quotationPricingEditable(policy)).toBe(false);
      expect(reportFieldsAllowed(policy, "quotations")).toBe(false);
    }
  });
  it("allows safe views for read-only quotation pricing and preserves legacy readable deal/product write behavior", () => {
    const policy = ctx([{ entity: "quotation", field: "pricing", access: "read" }]);
    expect(quotationPricingVisible(policy)).toBe(true);
    expect(quotationPricingEditable(policy)).toBe(false);
    expect(reportFieldsAllowed(policy, "quotations")).toBe(true);
    expect(quotationPricingEditable(ctx([{ entity: "product", field: "unit_price", access: "read" }]))).toBe(true);
  });
});
