"use server";

import { getPlatformAccess } from "@/lib/auth/platform";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { validDisplayName } from "./settings-personal-model";

export async function savePlatformDisplayName(input: string): Promise<ActionResult<undefined>> {
  await getPlatformAccess();
  const name = validDisplayName(input);
  if (!name) return { ok: false, code: "validation", error: "Enter a valid display name." };

  const db = await createClient();
  const { error } = await db.rpc("save_my_platform_display_name", { p_name: name });
  if (error) return { ok: false, code: "save_failed", error: "Could not save your display name. Try again." };
  return { ok: true, data: undefined };
}
