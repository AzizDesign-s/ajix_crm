import { z } from "zod";

export const twoFactorRules = ["optional", "administrators", "everyone"] as const;
export const noticeDays = [0, 7, 14, 30] as const;
const iso = z.iso.datetime({ offset: true });
const rule = z.enum(twoFactorRules);

export const securityPolicy = z.object({
  two_factor: rule,
  enforced_from: iso.nullable(),
  applies: z.boolean(),
  enrolled: z.boolean(),
  manage: z.boolean(),
  waiting: z.object({ administrators: z.number().int(), everyone: z.number().int() }).nullable(),
  history: z
    .array(
      z.object({
        id: z.uuid(),
        two_factor: rule,
        enforced_from: iso.nullable(),
        changed_by: z.uuid().nullable(),
        changed_at: iso,
      }),
    )
    .nullable(),
});
export type SecurityPolicy = z.infer<typeof securityPolicy>;

export const securityPolicyInput = z
  .object({
    twoFactor: rule,
    days: z.coerce
      .number()
      .refine((value) => (noticeDays as readonly number[]).includes(value))
      .nullable(),
  })
  .refine(({ twoFactor, days }) => (twoFactor === "optional") === (days === null));

export function policyState(policy: Pick<SecurityPolicy, "two_factor" | "enforced_from">, now = new Date()) {
  if (policy.two_factor === "optional" || !policy.enforced_from) return "optional" as const;
  return Date.parse(policy.enforced_from) <= now.getTime() ? ("active" as const) : ("scheduled" as const);
}
