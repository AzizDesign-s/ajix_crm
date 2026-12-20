"use server";

import { redirect } from "next/navigation";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

export async function changeAutomationSchedule(locale: string, form: FormData) {
  await requirePlatformAction("settings.manage");
  await requirePlatformAction("subscriptions.read");
  const path = "/" + (locale === "ar" ? "ar" : "en") + "/admin/automation";
  if ((await getAccessSummary())?.aal !== "aal2") redirect(path + "?schedule=failed");
  const raw = form.get("rule");
  const draft = z.uuid().safeParse(raw);
  if (raw !== "pause" && !draft.success) redirect(path + "?schedule=failed");
  const { error } = await (
    await createClient()
  ).rpc("set_platform_automation_schedule", {
    p_draft_id: draft.success ? draft.data : null,
  });
  redirect(path + (error ? "?schedule=failed" : "?schedule=saved"));
}
