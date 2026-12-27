"use server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { campaignMetadataChange, canEditCampaignMetadata } from "./campaign-metadata-model";
export async function changeCampaignMetadata(input: unknown) {
  const parsed = campaignMetadataChange.safeParse(input);
  if (!parsed.success) return "invalid" as const;
  const ctx = await requirePermission("marketing.manage", { write: true });
  if (!canEditCampaignMetadata(ctx)) return "failed" as const;
  const { campaign, revision, name, channel, utm_campaign, budget, currency } = parsed.data;
  const db = await createClient();
  const result = await db
    .from("campaigns")
    .update({ name, channel, utm_campaign: utm_campaign || null, budget, currency })
    .eq("organization_id", ctx.organization.id)
    .eq("id", campaign)
    .eq("updated_at", revision)
    .select("id")
    .maybeSingle();
  if (result.error) return "failed" as const;
  if (!result.data) return "conflict" as const;
  revalidatePath("/[locale]/app/marketing", "page");
  return "saved" as const;
}
