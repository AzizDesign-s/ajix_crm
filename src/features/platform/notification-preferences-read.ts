import "server-only";
import { createClient } from "@/lib/supabase/server";
import { inboxRowsSchema, settingsSchema } from "./notification-preferences-model";

export async function getPlatformNotificationPreferences() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_platform_inbox_preferences");
  const result = settingsSchema.safeParse(data);
  return !error && result.success ? result.data : null;
}

export async function getPlatformInbox(limit: number) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_platform_inbox", { p_limit: limit });
  const result = inboxRowsSchema.safeParse(data);
  return !error && result.success ? { rows: result.data, failed: false } : { rows: [], failed: true };
}
