import { z } from "zod";
export const scoreWeight = z.number().int().min(0).max(100);
const revision = z.string().regex(/^\d{1,18}$/);
export const scoreRules = z
  .object({ qualified: scoreWeight, priority: scoreWeight, follow_up: scoreWeight, revision })
  .refine((r) => r.qualified + r.priority + r.follow_up <= 100);
export const scoreCriterion = z.object({
  key: z.enum(["qualified", "priority", "follow_up"]),
  weight: scoreWeight,
  earned: scoreWeight,
});
export const scoreSnapshot = z.object({
  revision,
  record_revision: z.iso.datetime({ offset: true }),
  current: scoreWeight,
  suggested: scoreWeight,
  criteria: z.array(scoreCriterion).min(1).max(3),
});
export const scorePreview = z.discriminatedUnion("configured", [
  z.object({ configured: z.literal(false) }),
  z.object({ configured: z.literal(true), can_edit: z.boolean(), snapshot: scoreSnapshot }),
]);
export type ScoreRules = z.infer<typeof scoreRules>;
export type ScoreSnapshot = z.infer<typeof scoreSnapshot>;
