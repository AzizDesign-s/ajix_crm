import { z } from "zod";

const member = z.object({ kind: z.literal("member"), verified: z.boolean() }).strict();
const summary = z
  .object({
    kind: z.literal("summary"),
    total: z.number().int().nonnegative(),
    verified: z.number().int().nonnegative(),
    without_verified: z.number().int().nonnegative(),
  })
  .strict()
  .refine((r) => r.verified + r.without_verified === r.total);

export function employeeMfaReview(raw: unknown, expected: "member" | "summary") {
  const parsed = expected === "member" ? member.safeParse(raw) : summary.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
