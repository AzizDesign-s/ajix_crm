"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requirePlatformAction } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { platformHelpEdit, platformHelpLifecycle, platformHelpReview } from "./platform-help-editor-model";
export async function savePlatformHelp(form: FormData): Promise<boolean> {
  try {
    await requirePlatformAction("settings.manage");
    if ((await getAccessSummary())?.aal !== "aal2") return false;
    const args = platformHelpEdit(form);
    const db = await createClient();
    if (args.p_publish && form.get("audience") === "workspace") {
      const result = await db.rpc("publish_workspace_help_version", {
        p_id: args.p_id,
        p_confirm: true,
        p_generation: z.coerce
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER)
          .parse(form.get("generation") ?? Number.NaN),
      });
      if (result.error || result.data !== "published") return false;
      revalidatePath("/[locale]/app/help", "page");
    } else {
      const result = await db.rpc("platform_help_edit", args);
      if (result.error) return false;
    }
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
    const args = platformHelpReview(form);
    const db = await createClient();
    if (args.p_intent !== "submit" && form.get("audience") === "workspace") {
      const result = await db.rpc("review_workspace_help_version", {
        ...args,
        p_generation: z.coerce
          .number()
          .int()
          .nonnegative()
          .max(Number.MAX_SAFE_INTEGER)
          .parse(form.get("generation") ?? Number.NaN),
      });
      if (result.error || result.data !== "updated") return false;
    } else {
      const result = await db.rpc("platform_help_review", args);
      if (result.error) return false;
    }
    revalidatePath("/[locale]/admin/help", "page");
    return true;
  } catch {
    return false;
  }
}
