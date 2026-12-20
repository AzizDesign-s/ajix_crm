"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { parseOnboardingPreset } from "./organization-onboarding-presets";
import { onboardingTaskInput } from "./organization-onboarding-task-model";

export async function saveOnboardingTask(org: string, id: string | null, _previous: string, form: FormData) {
  try {
    await requirePlatformAction("organizations.read");
    await requirePlatformAction("organizations.manage");
    const input = onboardingTaskInput.parse(Object.fromEntries(form));
    const db = await createClient();
    const result = await db.rpc("platform_save_onboarding_task", {
      p_org: z.uuid().parse(org),
      p_id: z.uuid().nullable().parse(id),
      p_label: input.label,
      p_status: input.status,
      p_assignee: input.assignee,
    });
    if (result.error || !result.data) return "error";
    revalidatePath("/[locale]/admin/organizations/[id]", "page");
    return "saved";
  } catch {
    return "error";
  }
}

type SignOffStatus = "signed" | "workspace" | "owner" | "subscription" | "tasks" | "error";

export async function signOffOnboarding(
  org: string,
  _previous: SignOffStatus | "",
  form: FormData,
): Promise<SignOffStatus> {
  try {
    await requirePlatformAction("organizations.read");
    await requirePlatformAction("organizations.manage");
    if (form.get("confirm") !== "on") return "error";
    const db = await createClient();
    const { data, error } = await db.rpc("platform_sign_off_onboarding", { p_org: z.uuid().parse(org) });
    if (error) return "error";
    if (data === "signed") {
      revalidatePath("/[locale]/admin/organizations/[id]", "page");
      return data;
    }
    return data === "workspace" || data === "owner" || data === "subscription" || data === "tasks" ? data : "error";
  } catch {
    return "error";
  }
}

type PresetApplyState = "saved" | "already" | "workspace" | "capacity" | "error";

export async function applyOnboardingPreset(
  org: string,
  locale: string,
  _previous: PresetApplyState | "",
  form: FormData,
): Promise<PresetApplyState> {
  try {
    await requirePlatformAction("organizations.read");
    await requirePlatformAction("organizations.manage");
    const key = parseOnboardingPreset(form.get("preset"));
    if (!key || form.get("confirm") !== "on") return "error";
    const db = await createClient();
    const { data, error } = await db.rpc("platform_apply_onboarding_preset", {
      p_org: z.uuid().parse(org),
      p_key: key,
      p_locale: z.enum(["en", "ar"]).parse(locale),
    });
    if (error) return "error";
    if (data === "saved") revalidatePath("/[locale]/admin/organizations/[id]", "page");
    return data === "saved" || data === "already" || data === "workspace" || data === "capacity" ? data : "error";
  } catch {
    return "error";
  }
}
