"use server";

import { redirect } from "next/navigation";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

export async function changeAnalyticsRefresh(locale: string, form: FormData) {
  await requirePlatformAction("analytics.read");
  const path = "/" + (locale === "ar" ? "ar" : "en") + "/admin/analytics/schedule";
  if ((await getAccessSummary())?.aal !== "aal2") redirect(path + "?schedule=failed");
  const mode = form.get("mode");
  const frequency = z.enum(["daily", "weekly"]).safeParse(form.get("frequency"));
  const currency = z
    .string()
    .regex(/^[A-Z]{3}$/)
    .safeParse(form.get("currency"));
  if (mode !== "pause" && (mode !== "enable" || !frequency.success || !currency.success))
    redirect(path + "?schedule=failed");
  const { error } = await (
    await createClient()
  ).rpc("set_platform_analytics_refresh", {
    p_frequency: frequency.data ?? null,
    p_currency: currency.data ?? null,
    p_enable: mode === "enable",
  });
  redirect(path + (error ? "?schedule=failed" : "?schedule=saved"));
}
