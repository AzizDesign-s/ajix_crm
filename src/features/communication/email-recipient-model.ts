import { z } from "zod";
const email = z.email().max(254);
export const emailRecipientProof = z.object({
  to: email,
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  fullName: z.string().nullable(),
  company: z.string().nullable(),
});
export const emailRecipientOptions = z
  .array(
    z.object({
      kind: z.enum(["lead", "contact"]),
      id: z.uuid(),
      name: z.string(),
      email,
    }),
  )
  .max(400);

export const emailHistoryEntries = z
  .array(
    z.object({
      id: z.uuid(),
      to_email: z.string().min(1),
      subject: z.string(),
      status: z.enum(["queued", "sent", "failed", "not_configured", "unknown"]),
      created_at: z.iso.datetime({ offset: true }),
      sent_by: z.uuid().nullable(),
    }),
  )
  .max(100);
