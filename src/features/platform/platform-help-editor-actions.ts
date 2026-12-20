"use server";
import { revalidatePath } from "next/cache";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { platformHelpEdit, platformHelpLifecycle, platformHelpReview } from "./platform-help-editor-model";
export async function savePlatformHelp(form: FormData): Promise<boolean> {
  try {
    await requirePlatformAction("settings.manage");
    if ((await getAccessSummary())?.aal !== "aal2") return false;
    const { error } = await (await createClient()).rpc("platform_help_edit", platformHelpEdit(form));
    if (error) return false;
    revalidatePath("/[locale]/admin/help", "page");
    return true;
  } catch {
    return false;
  }
}

export async function changePlatformHelpLifecycle(form: FormData): Promise<boolean> {
  try {
    await requirePlatformAction("settings.manage");
    if ((await getAccessSummary())?.aal !== "aal2") return false;
    const { error } = await (await createClient()).rpc("platform_help_lifecycle", platformHelpLifecycle(form));
    if (error) return false;
    revalidatePath("/[locale]/admin/help", "page");
    return true;
  } catch {
    return false;
  }
}

export async function reviewPlatformHelp(form: FormData): Promise<boolean> {
  try {
    await requirePlatformAction("settings.manage");
    if ((await getAccessSummary())?.aal !== "aal2") return false;
    const { error } = await (await createClient()).rpc("platform_help_review", platformHelpReview(form));
    if (error) return false;
    revalidatePath("/[locale]/admin/help", "page");
    return true;
  } catch {
    return false;
  }
}
