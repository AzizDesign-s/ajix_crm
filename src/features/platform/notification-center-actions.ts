"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { platformNotificationLocale } from "./notification-center-model";
import { notificationCenterCopy } from "./notification-center-copy";

export async function createMyPlatformInboxTest(locale: unknown): Promise<ActionResult<undefined>> {
  const parsed = platformNotificationLocale.safeParse(locale);
  const c = notificationCenterCopy(typeof locale === "string" ? locale : "en");
  if (!parsed.success) return { ok: false, error: c.testError, code: "validation" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_platform_inbox_test", { p_locale: parsed.data });
  if (error) return { ok: false, error: c.testError, code: "could_not_create" };
  revalidatePath("/[locale]/admin", "layout");
  return { ok: true, data: undefined, message: c.sent };
}
