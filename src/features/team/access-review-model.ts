import { z } from "zod";

export const reviewIntervals = [30, 90, 180, 365] as const;
export const accessReviewState = z.object({
  open: z
    .object({
      id: z.uuid(),
      started_at: z.string(),
      items: z.array(
        z.object({
          membership: z.uuid(),
          name: z.string(),
          role: z.string(),
          current_role: z.string().nullable(),
          active: z.boolean(),
          decision: z.enum(["keep", "change"]).nullable(),
          decided_by: z.string().nullable(),
          mine: z.boolean(),
        }),
      ),
    })
    .nullable(),
  history: z.array(
    z.object({
      completed_at: z.string(),
      by: z.string().nullable(),
      next_review_on: z.string(),
      kept: z.number().int(),
      changed: z.number().int(),
    }),
  ),
});
export type AccessReviewState = z.infer<typeof accessReviewState>;

export const accessReviewChange = z.discriminatedUnion("operation", [
  z.strictObject({ org: z.uuid(), operation: z.literal("start") }),
  z.strictObject({
    org: z.uuid(),
    operation: z.literal("decide"),
    review: z.uuid(),
    membership: z.uuid(),
    decision: z.enum(["keep", "change"]),
  }),
  z.strictObject({
    org: z.uuid(),
    operation: z.literal("complete"),
    review: z.uuid(),
    days: z.union(reviewIntervals.map((d) => z.literal(d))),
  }),
]);

/** Active members still waiting for a decision; people who have left need none. */
export const undecided = (state: NonNullable<AccessReviewState["open"]>) =>
  state.items.filter((item) => item.active && !item.decision).length;
