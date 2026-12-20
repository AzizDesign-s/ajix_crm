import { expect, it } from "vitest";
import { reasonKey, successSignals } from "@/features/platform/customer-success-signals";
it("reports observed reasons and never treats unknown indicators or missing telemetry as healthy", () => {
  expect(reasonKey("Low activity")).toBe("low");
  expect(reasonKey("constructor")).toBe("unknown");
  expect(successSignals.safeParse({ engagement: [] }).success).toBe(false);
  expect(successSignals.safeParse({ engagement: [], churn_risk: [] }).success).toBe(true);
});
