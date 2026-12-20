"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { automationDraftInput } from "./automation-draft-model";
import { requirePlatformAction } from "@/lib/auth/platform";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveAutomationDraft(locale: string, form: FormData) {
  const access = await requirePlatformAction("settings.manage");
  const page = "/" + (locale === "ar" ? "ar" : "en") + "/admin/automation";
  if (!canPlatform(access, "subscriptions.read")) redirect(page + "?draft=failed");
  const input = automationDraftInput.safeParse({ name: form.get("name"), days: form.get("days") });
  if (!input.success) redirect(page + "?draft=invalid");
  const db = await createClient();
  const { error } = await db.rpc("save_platform_automation_draft", {
    p_name: input.data.name,
    p_days: Number(input.data.days),
  });
  if (error) redirect(page + "?draft=failed");
  revalidatePath(page);
  redirect(page + "?draft=saved");
}
