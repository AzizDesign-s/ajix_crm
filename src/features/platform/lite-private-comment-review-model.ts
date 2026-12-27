import { z } from "zod";

const stamp = z.iso.datetime({ offset: true });
export const liteCommentReviewSelection = z.strictObject({
  organization: z.uuid(),
  subscription: z.uuid(),
  member: z.uuid(),
});
export const liteCommentReviewSnapshot = z.strictObject({
  state: z.enum(["eligible", "runtime_off", "terms_not_current", "work_not_granted"]),
  configured: z.boolean(),
  revision: z.number().int().nonnegative(),
  granted_at: stamp,
  assigned_at: stamp,
  approval: stamp,
  version: z.uuid(),
  reviewed_at: stamp.nullable(),
});
export const liteCommentReviewInput = liteCommentReviewSelection.extend({
  snapshot: liteCommentReviewSnapshot,
  enable: z.boolean(),
  confirmed: z.literal(true),
});
export const liteCommentReviewStatus = z.enum([
  "enabled",
  "revoked",
  "unchanged",
  "unavailable",
  "conflict",
  "runtime_off",
  "terms_not_current",
  "work_not_granted",
]);
export type LiteCommentReviewSnapshot = z.infer<typeof liteCommentReviewSnapshot>;
