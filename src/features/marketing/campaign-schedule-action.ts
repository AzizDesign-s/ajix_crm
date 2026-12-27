"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { campaignScheduleChange } from "./campaign-schedule-model";

export async function changeCampaignSchedule(input: unknown) {
  const parsed = campaignScheduleChange.safeParse(input);
  if (!parsed.success) return "failed" as const;
  const ctx = await requirePermission("marketing.manage", { write: true });
  const { campaign, previous, next } = parsed.data;
  const db = await createClient();
  let query = db
    .from("campaigns")
    .update({ starts_on: next.starts_on, ends_on: next.ends_on })
    .eq("organization_id", ctx.organization.id)
    .eq("id", campaign);
  query = previous.starts_on === null ? query.is("starts_on", null) : query.eq("starts_on", previous.starts_on);
  query = previous.ends_on === null ? query.is("ends_on", null) : query.eq("ends_on", previous.ends_on);
  const result = await query.select("id").maybeSingle();
  if (result.error) return "failed" as const;
  if (!result.data) return "conflict" as const;
  revalidatePath("/[locale]/app/marketing", "page");
  return "saved" as const;
}
