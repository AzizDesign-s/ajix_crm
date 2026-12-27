import { describe, expect, it } from "vitest";
import { offerManualQuotationExpiry } from "@/features/quotations/expiry-model";
describe("workspace quotation expiry date", () => {
  it("includes the entire date in the workspace calendar rather than UTC", () => {
    const beforeDubaiMidnight = new Date("2027-04-16T19:59:59Z");
    const atDubaiMidnight = new Date("2027-04-16T20:00:00Z");
    expect(offerManualQuotationExpiry("2027-04-16", "Asia/Dubai", beforeDubaiMidnight)).toBe(false);
    expect(offerManualQuotationExpiry("2027-04-16", "Asia/Dubai", atDubaiMidnight)).toBe(true);
    expect(offerManualQuotationExpiry("2027-04-16", "UTC", atDubaiMidnight)).toBe(false);
    expect(offerManualQuotationExpiry(null, "Asia/Dubai", atDubaiMidnight)).toBe(false);
  });
});
