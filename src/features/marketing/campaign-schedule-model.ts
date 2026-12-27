import { z } from "zod";

export const campaignDates = z.strictObject({ starts_on: z.iso.date().nullable(), ends_on: z.iso.date().nullable() });
export type CampaignDates = z.infer<typeof campaignDates>;

export function orderedCampaignDates(start?: string | null, end?: string | null) {
  return !start || !end || start <= end;
}

export const campaignScheduleChange = z
  .strictObject({ campaign: z.uuid(), previous: campaignDates, next: campaignDates })
  .refine(({ next }) => orderedCampaignDates(next.starts_on, next.ends_on))
  .refine(({ previous, next }) => previous.starts_on !== next.starts_on || previous.ends_on !== next.ends_on);

export const campaignScheduleRows = z.array(campaignDates.extend({ id: z.uuid() })).max(100);
