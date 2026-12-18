"use server";
import { revalidatePath } from "next/cache";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { parseReleaseInput } from "./dashboard-preview-release-model";

export async function updateDashboardPreviewRelease(form: FormData) {
  try {
    await requirePlatformAction("settings.manage");
  } catch {
    return "forbidden" as const;
  }
  let payload;
  try {
    payload = parseReleaseInput(form);
  } catch {
    return "invalid" as const;
  }
  const { error } = await (await createClient()).rpc("set_dashboard_preview_release", payload);
  if (error) {
    if (error.code === "40001") return "conflict" as const;
    if (error.code === "42501") return "forbidden" as const;
    if (error.code === "22023") return "invalid" as const;
    return "failed" as const;
  }
  revalidatePath("/[locale]/admin/releases", "page");
  revalidatePath("/[locale]/app", "page");
  return "saved" as const;
}
