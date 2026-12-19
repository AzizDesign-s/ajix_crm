import { describe, expect, it } from "vitest";
import {
  analyticsCurrencyResult,
  analyticsMoneyHeader,
  analyticsReportQuery,
  requestedAnalyticsCurrency,
  scopeAnalyticsMonthly,
} from "@/features/platform/analytics-currency";

describe("analytics currency scope", () => {
  it("normalizes a currency code and defaults invalid input to AED", () => {
    expect(requestedAnalyticsCurrency(" usd ")).toBe("USD");
    expect(requestedAnalyticsCurrency("USD,AED")).toBe("AED");
    expect(requestedAnalyticsCurrency(undefined)).toBe("AED");
    expect(analyticsReportQuery(6, "EUR")).toBe("months=6&currency=EUR");
  });

  it("replaces legacy money totals but leaves nonfinancial counts alone", () => {
    const legacy = [{ month: "2026-12", collected: 100, invoiced: 200, renewals: 3 }];
    expect(scopeAnalyticsMonthly(legacy, [{ month: "2026-12", collected: 0, invoiced: 50 }])).toEqual([
      { month: "2026-12", collected: 0, invoiced: 50, renewals: 3 },
    ]);
    expect(scopeAnalyticsMonthly(legacy, [])).toBeNull();
    expect(analyticsMoneyHeader("invoiced", "USD")).toBe("invoiced_usd");
    expect(analyticsMoneyHeader("renewals", "USD")).toBe("renewals");
  });

  it("rejects a currency response whose selected currency is not in the options", () => {
    expect(analyticsCurrencyResult.safeParse({ currency: "USD", currencies: ["AED"], monthly: [] }).success).toBe(
      false,
    );
  });
});
