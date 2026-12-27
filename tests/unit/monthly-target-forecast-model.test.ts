import { describe, expect, it } from "vitest";
import {
  canShowMonthlyTargetForecast,
  formatMonthlyForecastAmount,
  monthlyTargetForecastModel,
} from "@/features/reports/monthly-target-forecast-model";
import type { WorkspaceContext } from "@/lib/permissions";

const ctx = {
  role: { is_superuser: false },
  accessLevel: "read",
  modules: ["deals"],
  permissions: { "deals.read": "own" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;

describe("monthly target forecast display", () => {
  it("permits only self comparison for own-deal scope without requiring broad report access", () => {
    expect(canShowMonthlyTargetForecast(ctx, "personal")).toBe(true);
    expect(canShowMonthlyTargetForecast(ctx, "organization")).toBe(false);
    const broader = {
      ...ctx,
      modules: ["deals", "reports"],
      permissions: { "deals.read": "all", "reports.read": "all" },
    } as WorkspaceContext;
    expect(canShowMonthlyTargetForecast(broader, "organization")).toBe(true);
    expect(canShowMonthlyTargetForecast({ ...ctx, accessLevel: "none" }, "personal")).toBe(false);
    expect(canShowMonthlyTargetForecast({ ...ctx, modules: [] }, "personal")).toBe(false);
    expect(
      canShowMonthlyTargetForecast(
        { ...ctx, fieldPermissions: [{ entity: "deal", field: "owner_id", access: "hidden" }] },
        "personal",
      ),
    ).toBe(false);
    expect(
      canShowMonthlyTargetForecast(
        { ...ctx, fieldPermissions: [{ entity: "deal", field: "probability", access: "hidden" }] },
        "personal",
      ),
    ).toBe(false);
  });
  it("distinguishes an unset target from an actual empty or nonzero forecast", () => {
    const v = {
      month: "2026-12-01",
      today: "2026-12-23",
      timezone: "Asia/Dubai",
      currency: "KWD",
      target: null,
      booked: "0",
      weighted: "0",
      open_count: 0,
      projected: "0",
      variance: null,
    };
    expect(monthlyTargetForecastModel.safeParse(v).success).toBe(true);
    expect(monthlyTargetForecastModel.safeParse({ ...v, weighted: 1 }).success).toBe(false);
    expect(monthlyTargetForecastModel.safeParse({ ...v, weighted: "0.0001" }).success).toBe(false);
  });
  it("formats an exact large decimal without Number rounding and preserves stored precision", () => {
    expect(formatMonthlyForecastAmount("9007199254740993.005", "KWD", "en")).toContain("9,007,199,254,740,993.005");
    expect(formatMonthlyForecastAmount("150.25", "KWD", "en")).toContain("150.250");
    expect(formatMonthlyForecastAmount("150.25", "JPY", "en")).toContain("150.25");
    expect(formatMonthlyForecastAmount("150.25", "AED", "ar")).toBe(
      new Intl.NumberFormat("ar-AE", { style: "currency", currency: "AED" }).format(150.25),
    );
  });
});
