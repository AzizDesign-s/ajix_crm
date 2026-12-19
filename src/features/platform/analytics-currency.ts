import { z } from "zod";

export const DEFAULT_ANALYTICS_CURRENCY = "AED";
const code = z.string().regex(/^[A-Z]{3}$/);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export function requestedAnalyticsCurrency(value: string | null | undefined) {
  const parsed = code.safeParse(value?.trim().toUpperCase());
  return parsed.success ? parsed.data : DEFAULT_ANALYTICS_CURRENCY;
}

export const analyticsCurrencyResult = z
  .object({
    currency: code,
    currencies: z.array(code),
    monthly: z.array(
      z.object({
        month,
        collected: z.number().finite(),
        invoiced: z.number().finite(),
      }),
    ),
  })
  .refine(({ currencies, currency }) => currencies.includes(currency));

export function scopeAnalyticsMonthly<T extends { month: string }>(
  monthly: T[],
  amounts: z.infer<typeof analyticsCurrencyResult>["monthly"],
) {
  const byMonth = new Map(amounts.map(({ month, ...financials }) => [month, financials]));
  if (
    byMonth.size !== monthly.length ||
    amounts.length !== monthly.length ||
    monthly.some(({ month }) => !byMonth.has(month))
  )
    return null;
  return monthly.map((row) => ({ ...row, ...byMonth.get(row.month)! }));
}

export function analyticsReportQuery(months: number, currency: string) {
  return new URLSearchParams({ months: String(months), currency }).toString();
}

export function analyticsMoneyHeader(key: string, currency: string) {
  return key === "invoiced" || key === "collected" ? key + "_" + currency.toLowerCase() : key;
}

export function analyticsCurrencyCopy(locale: string) {
  return locale === "ar"
    ? {
        label: "عملة الإيرادات",
        apply: "تطبيق",
        scope: (currency: string) => `الإيرادات بعملة ${currency} فقط، من دون تحويل. مؤشرات النشاط تشمل جميع العملات.`,
        fallback: (currency: string) => `العملة المطلوبة غير متاحة. تُعرض الإيرادات بعملة ${currency}.`,
      }
    : {
        label: "Revenue currency",
        apply: "Apply",
        scope: (currency: string) =>
          `Revenue shown in ${currency} only, without conversion. Activity metrics are not filtered by currency.`,
        fallback: (currency: string) => `The requested currency is unavailable. Showing revenue in ${currency}.`,
      };
}
