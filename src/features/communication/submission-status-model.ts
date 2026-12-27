import { z } from "zod";

export const submissionStatusRows = z
  .array(
    z.strictObject({
      attemptId: z.uuid(),
      state: z.enum(["unknown", "accepted", "accepted_untracked", "tracked", "not_configured", "cancelled"]),
      kind: z.enum(["lead", "contact", "manual"]),
      createdAt: z.iso.datetime({ offset: true }),
      resolvedAt: z.iso.datetime({ offset: true }).nullable(),
    }),
  )
  .max(30);

export type SubmissionStatusRow = z.infer<typeof submissionStatusRows>[number];
export type SubmissionStatusResult = { ok: true; rows: SubmissionStatusRow[] } | { ok: false; error: string };

export const quoteSubmissionQuery = z.strictObject({
  workspaceId: z.uuid(),
  quoteId: z.uuid(),
  versionId: z.uuid(),
  to: z.string().trim().toLowerCase().email().max(254),
  manual: z.boolean(),
});
