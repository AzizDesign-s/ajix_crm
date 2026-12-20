"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { automationPreviewDraftId } from "./automation-preview-model";

export async function runAutomationPreview(locale: string, form: FormData) {
  const access = await requirePlatformAction("settings.manage");
  const summary = await getAccessSummary();
  const path = "/" + (locale === "ar" ? "ar" : "en") + "/admin/automation";
  const draft = automationPreviewDraftId.safeParse(form.get("draftId"));
  if (!canPlatform(access, "subscriptions.read") || summary?.aal !== "aal2" || !draft.success) {
    redirect(path + "?draft=preview-failed");
  }
  const db = await createClient();
  const { error } = await db.rpc("run_platform_automation_preview", { p_draft_id: draft.data });
  if (error) redirect(path + "?draft=preview-failed");
  revalidatePath(path);
  redirect(path + "?draft=preview-recorded");
}
