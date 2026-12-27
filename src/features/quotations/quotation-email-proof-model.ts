import { z } from "zod";

export const quotationEmailProof = z.object({
  versionId: z.uuid(),
  to: z.email().max(254),
  fullName: z.string().nullable(),
});

export const quotationEmailDraft = z.object({
  to: z.string().trim().toLowerCase().email().max(254),
  subject: z.string().trim().min(1).max(200),
  message: z.string().max(5000).default(""),
  locale: z.enum(["en", "ar"]).default("en"),
  versionId: z.uuid(),
  manual: z.boolean(),
});
