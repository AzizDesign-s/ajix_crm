import { z } from "zod";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { reportFieldsAllowed } from "./field-visibility";

export const forecastHorizons = [30, 60, 90] as const;
export function workspaceForecastHorizon(value: unknown) {
  return forecastHorizons.find((n) => String(n) === value) ?? 30;
}
export function canSeeWorkspaceForecast(ctx: WorkspaceContext) {
  return can(ctx, "reports.read") && can(ctx, "deals.read") && reportFieldsAllowed(ctx, "forecast");
}
export const workspaceForecastRows = z.array(
  z.object({
    currency: z.string().regex(/^[A-Z]{3}$/),
    bucket: z.enum(["period", "past", "undated"]),
    count: z.number().int().nonnegative(),
    pipeline_value: z.number().finite(),
    weighted_value: z.number().finite(),
  }),
);
