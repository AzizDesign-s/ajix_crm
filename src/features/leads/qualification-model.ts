import { z } from "zod";
export const leadReasonRows = z
  .array(
    z.object({
      reason_key: z.string().max(36),
      label_en: z.string(),
      label_ar: z.string(),
      active: z.boolean(),
      custom: z.boolean(),
    }),
  )
  .max(24);
export type LeadReasonRow = z.infer<typeof leadReasonRows>[number];
