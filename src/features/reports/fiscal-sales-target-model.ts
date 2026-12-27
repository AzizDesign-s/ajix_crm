import { z } from "zod";
const amount = z.string().regex(/^\d+(\.\d{1,2})?$/);
const positiveAmount = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/)
  .refine((value) => /[1-9]/.test(value));
const periodKind = z.enum(["quarter", "year"]);
const periodBase = z.object({
  kind: periodKind,
  period_start: z.iso.date(),
  period_end: z.iso.date(),
  fiscal_start_month: z.number().int().min(1).max(12),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string().min(1).max(100),
});
const period = periodBase
  .extend({
    quarter_no: z.number().int().min(1).max(4).nullable(),
    target: positiveAmount.nullable(),
    achieved: amount,
    remaining: amount.nullable(),
    percentage: z
      .string()
      .regex(/^\d+(\.\d)?$/)
      .nullable(),
  })
  .refine(
    (p) =>
      p.period_end > p.period_start &&
      (p.kind === "quarter" ? p.quarter_no !== null : p.quarter_no === null) &&
      (p.target === null) === (p.remaining === null) &&
      (p.target === null) === (p.percentage === null),
  );
export const fiscalSalesTargetsModel = z
  .object({ can_set: z.boolean(), periods: z.array(period).length(2) })
  .refine((v) => new Set(v.periods.map((p) => p.kind)).size === 2);
export type FiscalSalesPeriod = z.infer<typeof period>;
export const fiscalSalesTargetInput = periodBase
  .extend({ org: z.uuid(), expected: positiveAmount.nullable(), target: positiveAmount })
  .refine((p) => p.period_end > p.period_start);

/** Preserve the database's rounded achievement percentage without converting the full decimal to Number. */
export function formatFiscalAchievement(value: string, locale: string) {
  const [integer, fraction = "0"] = value.split(".");
  const culture = locale === "ar" ? "ar-AE" : "en-AE";
  const decimal = new Intl.NumberFormat(culture, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const digit = new Intl.NumberFormat(culture, { useGrouping: false }).format(Number(fraction));
  const number = decimal
    .formatToParts(BigInt(integer!))
    .map((part) => (part.type === "fraction" ? digit : part.value))
    .join("");
  const parts = new Intl.NumberFormat(culture, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).formatToParts(0);
  let inserted = false;
  return parts
    .map((part) => {
      if (["integer", "group", "decimal", "fraction"].includes(part.type)) {
        if (inserted) return "";
        inserted = true;
        return number;
      }
      return part.value;
    })
    .join("");
}
