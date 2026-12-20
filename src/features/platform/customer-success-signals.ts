import { z } from "zod";
const base = z.object({ id: z.uuid(), name: z.string() });
export const successSignals = z.object({
  engagement: z
    .array(base.extend({ active_users: z.number().int().nonnegative(), records_30d: z.number().int().nonnegative() }))
    .max(15),
  churn_risk: z
    .array(
      base.extend({
        status: z.enum(["active", "trialing", "grace"]),
        current_period_end: z.iso.datetime({ offset: true }).or(z.iso.date()).nullable(),
        indicator: z.string(),
      }),
    )
    .max(25),
});
export const signalKeys = {
  "In grace period": "grace",
  "Trial ending": "trial",
  "Overdue invoice": "overdue",
  "Low activity": "low",
} as const;
export function reasonKey(value: string) {
  return Object.hasOwn(signalKeys, value) ? signalKeys[value as keyof typeof signalKeys] : "unknown";
}
