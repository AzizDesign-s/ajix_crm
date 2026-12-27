import { z } from "zod";
import { can, fieldAccess, scopeOf, type WorkspaceContext } from "@/lib/permissions";

const amount = z.string().regex(/^\d+(\.\d{1,3})?$/);
export const monthlyTargetForecastModel = z.object({
  month: z.iso.date(),
  today: z.iso.date(),
  timezone: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  target: amount.nullable(),
  booked: amount,
  weighted: amount,
  open_count: z.number().int().nonnegative(),
  projected: amount,
  variance: z
    .string()
    .regex(/^-?\d+(\.\d{1,3})?$/)
    .nullable(),
});

export type MonthlyTargetForecastValues = z.infer<typeof monthlyTargetForecastModel>;
export type ForecastScope = "organization" | "personal";

export function canShowMonthlyTargetForecast(ctx: WorkspaceContext, scope: ForecastScope) {
  const fields = [
    "status",
    "value",
    "currency",
    "probability",
    "expected_close_date",
    "won_at",
    "stage_id",
    "pipeline_id",
  ];
  if (scope === "personal") fields.push("owner_id");
  return (
    can(ctx, "deals.read") &&
    fields.every((name) => fieldAccess(ctx, "deal", name) !== "hidden") &&
    (scope === "personal" ||
      (can(ctx, "reports.read") && scopeOf(ctx, "reports.read") === "all" && scopeOf(ctx, "deals.read") === "all"))
  );
}

/** Avoid Number conversion of the full decimal. Keep the CRM's stored fractional digits even for currencies displayed with fewer. */
export function formatMonthlyForecastAmount(value: string, currency: string, locale: string) {
  const [integer, fraction = ""] = value.split(".");
  const culture = locale === "ar" ? "ar-AE" : "en-AE";
  const defaults = new Intl.NumberFormat(culture, { style: "currency", currency });
  const precision = Math.max(2, fraction.length, defaults.resolvedOptions().maximumFractionDigits ?? 2);
  const currencyFormatter = new Intl.NumberFormat(culture, {
    style: "currency",
    currency,
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
  const fractionFormatter = new Intl.NumberFormat(culture, { minimumIntegerDigits: precision, useGrouping: false });
  const fractionValue = fractionFormatter.format(Number(fraction.padEnd(precision, "0")));
  return currencyFormatter
    .formatToParts(BigInt(integer!))
    .map((part) => (part.type === "fraction" ? fractionValue : part.value))
    .join("");
}
