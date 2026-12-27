import { z } from "zod";
import { CURRENCIES } from "@/config/site";
import { canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
export function canEditCampaignMetadata(ctx: WorkspaceContext) {
  return (
    canWrite(ctx, "marketing.manage") &&
    ["name", "channel", "utm_campaign", "budget", "currency"].every(
      (field) => fieldAccess(ctx, "campaign", field) === "edit",
    )
  );
}
export const campaignMetadataChange = z.strictObject({
  campaign: z.uuid(),
  revision: z.iso.datetime({ offset: true }),
  name: z.string().trim().min(1).max(160),
  channel: z.enum(["meta", "google", "email", "website", "event", "referral", "other"]),
  utm_campaign: z.string().trim().max(120).nullable(),
  budget: z
    .string()
    .regex(/^\d{1,12}(?:\.\d{1,2})?$/)
    .nullable(),
  currency: z.enum(CURRENCIES),
});
export const campaignMetadataRevision = z.object({
  id: z.uuid(),
  updated_at: z.iso.datetime({ offset: true }),
  starts_on: z.iso.date().nullable(),
  ends_on: z.iso.date().nullable(),
});
