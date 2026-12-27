import { z } from "zod";

export const campaignLifecycleChange = z.discriminatedUnion("action", [
  z.strictObject({ campaign: z.uuid(), action: z.literal("owner"), owner: z.uuid() }),
  z.strictObject({ campaign: z.uuid(), action: z.enum(["archive", "restore", "delete"]) }),
]);
export const campaignDetails = z.object({
  owner_id: z.uuid().nullable(),
  in_use: z.boolean(),
  archived: z.boolean(),
  history: z
    .array(z.object({ action: z.string(), actor_id: z.uuid().nullable(), at: z.string(), fields: z.array(z.string()) }))
    .max(20),
});

const events = {
  "campaigns.insert": "created",
  "campaigns.update": "updated",
  "campaign.archived": "archived",
  "campaign.restored": "restored",
} as const;
export type CampaignEvent = (typeof events)[keyof typeof events] | "ownerChanged" | "other";
export function campaignEvent(action: string, fields: readonly string[]): CampaignEvent {
  if (action === "campaigns.update" && fields.length === 1 && fields[0] === "owner_id") return "ownerChanged";
  return events[action as keyof typeof events] ?? "other";
}

/** Archived campaigns cannot be picked for new work; a record that already has one keeps showing it. */
export function campaignOptions(
  campaigns: readonly { id: string; name: string; archived: boolean }[],
  archivedLabel?: string,
) {
  return campaigns
    .filter((campaign) => !campaign.archived || archivedLabel)
    .map((campaign) => ({
      value: campaign.id,
      label: campaign.archived ? `${campaign.name} (${archivedLabel})` : campaign.name,
    }));
}
