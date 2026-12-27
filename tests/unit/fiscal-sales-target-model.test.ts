import { describe, expect, it } from "vitest";
import {
  fiscalSalesTargetsModel,
  fiscalSalesTargetInput,
  formatFiscalAchievement,
} from "@/features/reports/fiscal-sales-target-model";

const org = "219a8a4e-2137-43b9-a021-a361092ac733";
const quarter = {
  kind: "quarter",
  period_start: "2026-11-01",
  period_end: "2027-02-01",
  fiscal_start_month: 5,
  quarter_no: 3,
  currency: "AED",
  timezone: "Asia/Dubai",
  target: null,
  achieved: "0",
  remaining: null,
  percentage: null,
};
const year = { ...quarter, kind: "year", period_start: "2026-05-01", period_end: "2027-05-01", quarter_no: null };

describe("fiscal target display and save model", () => {
  it("distinguishes an independent unset target from actual zero achievement", () => {
    const data = { can_set: true, periods: [quarter, year] };
    expect(fiscalSalesTargetsModel.safeParse(data).success).toBe(true);
    expect(
      fiscalSalesTargetsModel.safeParse({
        ...data,
        periods: [{ ...quarter, target: "100.25", remaining: "100.25", percentage: "0.0" }, year],
      }).success,
    ).toBe(true);
    expect(
      fiscalSalesTargetsModel.safeParse({ ...data, periods: [{ ...quarter, target: "100", remaining: null }, year] })
        .success,
    ).toBe(false);
    expect(fiscalSalesTargetsModel.safeParse({ ...data, periods: [quarter, quarter] }).success).toBe(false);
  });
  it("accepts only positive exact target values and explicit period snapshot", () => {
    const v = { org, ...quarter, expected: null, target: "999999999999.99" };
    expect(fiscalSalesTargetInput.safeParse(v).success).toBe(true);
    expect(fiscalSalesTargetInput.safeParse({ ...v, target: "0.00" }).success).toBe(false);
    expect(fiscalSalesTargetInput.safeParse({ ...v, target: "1.001" }).success).toBe(false);
    expect(fiscalSalesTargetInput.safeParse({ ...v, target: "1000000000000" }).success).toBe(false);
    expect(fiscalSalesTargetInput.safeParse({ ...v, expected: "0" }).success).toBe(false);
    expect(fiscalSalesTargetInput.safeParse({ ...v, period_end: "2026-10-01" }).success).toBe(false);
  });
  it("formats an exact rounded percentage without binary rounding loss", () => {
    expect(formatFiscalAchievement("9007199254740993.1", "en")).toBe("9,007,199,254,740,993.1%");
    expect(formatFiscalAchievement("16.4", "ar")).toBe(
      new Intl.NumberFormat("ar-AE", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
        0.164,
      ),
    );
  });
});
