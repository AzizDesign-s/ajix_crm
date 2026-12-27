import { z } from "zod";
import { reminderStatuses } from "./workspace-billing-reminders-model";

export const billingBalanceLimit = 500;
const invoice = z.object({
  status: z.enum(["issued", "partially_paid", "paid", "overdue", "void"]),
  due_date: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  balance_due: z.union([z.number().finite(), z.string().regex(/^-?\d+(\.\d{1,2})?$/)]),
});
const countsSchema = z.object({
  outstanding: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  upcoming: z.number().int().nonnegative(),
});
export type BalanceCounts = z.infer<typeof countsSchema>;
type Bucket = keyof BalanceCounts;
function cents(value: string | number) {
  const text = String(value);
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null;
  const negative = text.startsWith("-");
  const [whole, fraction = ""] = text.replace("-", "").split(".");
  const result = (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))) * (negative ? -1n : 1n);
  return result <= BigInt(Number.MAX_SAFE_INTEGER) && result >= -BigInt(Number.MAX_SAFE_INTEGER) ? result : null;
}
export function billingBalanceSummary(raw: unknown, today: string, exactCounts?: unknown, limited = false) {
  if (!z.iso.date().safeParse(today).success) return null;
  const parsed = z
    .array(invoice)
    .max(limited ? 25 : billingBalanceLimit)
    .safeParse(raw);
  const exact = countsSchema.safeParse(exactCounts);
  if (!limited && (!exact.success || exact.data.outstanding !== exact.data.overdue + exact.data.upcoming)) return null;
  if (!parsed.success) return limited || !exact.success ? null : { counts: exact.data, amounts: null };
  const counts: BalanceCounts = { outstanding: 0, overdue: 0, upcoming: 0 };
  const amounts: Record<Bucket, Map<string, bigint>> = {
    outstanding: new Map(),
    overdue: new Map(),
    upcoming: new Map(),
  };
  for (const row of parsed.data) {
    const amount = cents(row.balance_due);
    if (amount === null) return limited || !exact.success ? null : { counts: exact.data, amounts: null };
    if (!reminderStatuses.some((status) => status === row.status) || amount <= 0n) continue;
    const bucket = row.due_date < today ? "overdue" : "upcoming";
    for (const key of ["outstanding", bucket] as const) {
      counts[key]++;
      amounts[key].set(row.currency, (amounts[key].get(row.currency) ?? 0n) + amount);
    }
  }
  if (!limited && exact.success && (Object.keys(counts) as Bucket[]).some((key) => counts[key] !== exact.data[key]))
    return { counts: exact.data, amounts: null };
  if (Object.values(amounts).some((map) => [...map.values()].some((v) => v > BigInt(Number.MAX_SAFE_INTEGER))))
    return { counts, amounts: null };
  const values = (key: Bucket) =>
    [...amounts[key]]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, amount]) => ({ currency, amount: Number(amount) / 100 }));
  return {
    counts,
    amounts: { outstanding: values("outstanding"), overdue: values("overdue"), upcoming: values("upcoming") },
  };
}
