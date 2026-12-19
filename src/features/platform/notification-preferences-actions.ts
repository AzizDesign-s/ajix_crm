"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { inputSchema } from "./notification-preferences-model";

const failure = (error: string): ActionResult<undefined> => ({ ok: false, error, code: "validation" });

export async function savePlatformNotificationPreferences(input: unknown): Promise<ActionResult<undefined>> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return failure("Invalid notification preferences.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_platform_inbox_preferences", {
    p_scope: parsed.data.scope,
    p_show_read: parsed.data.read,
    p_show_preview: parsed.data.preview,
  });
  if (error) return failure("Could not save notification preferences.");
  revalidatePath("/[locale]/admin", "layout");
  return { ok: true, data: undefined };
}

export async function markPlatformInboxRead(ids?: string[]): Promise<ActionResult<undefined>> {
  const parsed = z.array(z.string().uuid()).max(100).optional().safeParse(ids);
  if (!parsed.success) return failure("Invalid notification references.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_platform_inbox_read", { p_ids: parsed.data ?? null });
  if (error) return failure("Could not mark platform notifications as read.");
  revalidatePath("/[locale]/admin", "layout");
  return { ok: true, data: undefined };
}
