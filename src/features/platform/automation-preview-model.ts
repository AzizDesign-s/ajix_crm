import { z } from "zod";

export const automationPreviewDraftId = z.string().uuid();

export const automationPreviewRows = z.array(
  z.object({
    id: z.string().uuid(),
    draft_name: z.string().min(1).max(80),
    deadline_days: z.union([z.literal(7), z.literal(30)]),
    matched_count: z.number().int().nonnegative(),
    previewed_at: z.string().datetime({ offset: true }),
  }),
);
