"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { campaignStatusChange } from "./campaign-status-model";

export async function changeCampaignStatus(input: unknown) {
  const parsed = campaignStatusChange.safeParse(input);
  if (!parsed.success) return "failed" as const;
  const ctx = await requirePermission("marketing.manage", { write: true });
  const { campaign, previous, next } = parsed.data;
  const db = await createClient();
  const result = await db
    .from("campaigns")
    .update({ status: next })
    .eq("organization_id", ctx.organization.id)
    .eq("id", campaign)
    .eq("status", previous)
    .select("id")
    .maybeSingle();
  if (result.error) return "failed" as const;
  if (!result.data) return "conflict" as const;
  revalidatePath("/[locale]/app/marketing", "page");
  return "saved" as const;
}
