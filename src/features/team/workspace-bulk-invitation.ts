import { z } from "zod";

export const bulkInviteMax = 20;
const emailList = z.array(z.email().max(254)).min(1).max(bulkInviteMax);
export function parseBulkEmails(raw: string) {
  if (raw.length > 5200) return null;
  const emails = raw
    .split(/\r?\n/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const result = emailList.safeParse(emails);
  return result.success && new Set(emails).size === emails.length ? result.data : null;
}
export const bulkInviteRequest = z.object({
  role: z.uuid(),
  team: z.uuid().nullable(),
  emails: z.string().max(5200),
  confirmed: z.boolean().optional(),
});
export const bulkInvitePreview = z.object({
  rows: z
    .array(z.object({ email: z.string(), status: z.enum(["member", "pending", "ready"]) }))
    .min(1)
    .max(bulkInviteMax),
  available: z.number().nullable(),
  limit: z.number().nullable(),
  has_subscription: z.boolean(),
  can_issue: z.boolean(),
});
export type BulkInvitePreview = z.infer<typeof bulkInvitePreview>;
export type BulkInviteLink = { email: string; link: string };
