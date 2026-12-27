import { describe, expect, it } from "vitest";
import {
  canSeeWorkspaceForecast,
  workspaceForecastHorizon,
  workspaceForecastRows,
} from "@/features/reports/currency-forecast-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = {
  role: { is_superuser: false },
  modules: ["reports", "deals"],
  accessLevel: "read",
  permissions: { "reports.read": "all", "deals.read": "own" },
  fieldPermissions: [],
} as unknown as WorkspaceContext;
describe("currency forecast", () => {
  it("requires reporting and financially visible deal access", () => {
    expect(canSeeWorkspaceForecast(ctx)).toBe(true);
    expect(
      canSeeWorkspaceForecast({
        ...ctx,
        fieldPermissions: [{ entity: "deal", field: "probability", access: "hidden" }],
      }),
    ).toBe(false);
    expect(canSeeWorkspaceForecast({ ...ctx, modules: ["reports"] })).toBe(false);
  });
  it("limits horizon choices and validates original currencies", () => {
    expect(workspaceForecastHorizon("90")).toBe(90);
    expect(workspaceForecastHorizon("1000")).toBe(30);
    expect(
      workspaceForecastRows.safeParse([
        { currency: "AED", bucket: "period", count: 1, pipeline_value: 10, weighted_value: 5 },
      ]).success,
    ).toBe(true);
    expect(
      workspaceForecastRows.safeParse([
        { currency: "ALL currencies", bucket: "period", count: 1, pipeline_value: 10, weighted_value: 5 },
      ]).success,
    ).toBe(false);
  });
});

it.each(["expected_close_date", "currency", "status", "value", "probability"])(
  "respects hidden/read forecast dependency %s",
  (field) => {
    expect(canSeeWorkspaceForecast({ ...ctx, fieldPermissions: [{ entity: "deal", field, access: "hidden" }] })).toBe(
      false,
    );
    expect(canSeeWorkspaceForecast({ ...ctx, fieldPermissions: [{ entity: "deal", field, access: "read" }] })).toBe(
      true,
    );
  },
);
