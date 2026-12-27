import { describe, expect, it } from "vitest";
import { applyTemplateTerms, type QuoteTermsTemplate } from "@/features/quotations/terms-template-model";
describe("quotation template validity", () => {
  it("adds exact calendar days without altering other draft fields", () => {
    const template: QuoteTermsTemplate = {
      id: "7a4f2d1d-4773-4d3f-a3f1-330e411fca03",
      name: "Terms",
      name_ar: "الشروط",
      terms: "Plain text",
      validity_days: 2,
    };
    expect(applyTemplateTerms("2028-02-28", template)).toEqual({ terms: "Plain text", valid_until: "2028-03-01" });
    expect(applyTemplateTerms("2027-02-29", template)).toBeNull();
  });
});
