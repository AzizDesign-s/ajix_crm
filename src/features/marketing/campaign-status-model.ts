import { z } from "zod";

export const campaignStatuses = ["draft", "active", "paused", "completed"] as const;
export const campaignStatus = z.enum(campaignStatuses);
export type CampaignStatus = z.infer<typeof campaignStatus>;
export const campaignStatusChange = z
  .strictObject({ campaign: z.uuid(), previous: campaignStatus, next: campaignStatus })
  .refine((value) => value.previous !== value.next);
