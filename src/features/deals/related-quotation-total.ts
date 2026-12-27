import { formatCurrency } from "@/lib/utils";

export function relatedQuotationTotal(total: number | string | null | undefined, currency: string, locale: string) {
  if (!/^[A-Z]{3}$/.test(currency)) return formatCurrency(undefined, undefined, locale);
  return formatCurrency(total, currency, locale);
}
