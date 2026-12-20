import { z } from "zod";
import type { SearchParams } from "@/lib/list-params";
const day = z.iso.date();
const currencyCode = z.string().regex(/^[A-Z]{3}$/);
const item = z.object({
  from: day,
  through: day,
  invoiced: z.number().finite(),
  collected: z.number().finite(),
  new_organizations: z.number().int().nonnegative(),
});
export const reportMetrics = ["new_organizations", "invoiced", "collected"] as const;
export const analyticsDateRangeResult = z.object({ currency: currencyCode, current: item, prior: item });
export function analyticsDateRange(params: SearchParams | URLSearchParams, now = new Date()) {
  const get = (k: string) =>
    params instanceof URLSearchParams
      ? params.getAll(k).length > 1
        ? false
        : (params.get(k) ?? undefined)
      : params[k];
  const start = get("from"),
    end = get("through"),
    code = get("currency") ?? "AED";
  const currency = currencyCode.safeParse(code);
  const selected = params instanceof URLSearchParams ? params.getAll("metric") : [params.metric ?? []].flat();
  if (
    selected.length > reportMetrics.length ||
    new Set(selected).size !== selected.length ||
    selected.some((value) => !reportMetrics.some((key) => key === value))
  )
    return { state: "invalid" } as const;
  const metrics = reportMetrics.filter((key) => !selected.length || selected.includes(key));
  if (start === undefined && end === undefined && currency.success)
    return { state: "empty", currency: currency.data, metrics } as const;
  const from = day.safeParse(start),
    through = day.safeParse(end);
  if (
    !from.success ||
    !through.success ||
    !currency.success ||
    from.data < "2000-01-01" ||
    through.data > now.toISOString().slice(0, 10) ||
    through.data < from.data ||
    (Date.parse(through.data) - Date.parse(from.data)) / 86400000 > 365
  )
    return { state: "invalid" } as const;
  const rpc = { p_from: from.data, p_through: through.data, p_currency: currency.data };
  const query = new URLSearchParams({ from: from.data, through: through.data, currency: currency.data });
  for (const metric of metrics) query.append("metric", metric);
  return {
    state: "valid",
    metrics,
    rpc,
    query: query.toString(),
  } as const;
}
