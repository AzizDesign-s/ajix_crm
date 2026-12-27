"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { availableLandingKeys, isLandingKey } from "./workspace-landing-model";

export async function saveWorkspaceLanding(orgId: string, value: unknown) {
  const t = await getTranslations("workspaceLanding");
  const workspace = await resolveWorkspace();
  if (
    !workspace.ok ||
    workspace.ctx.organization.id !== orgId ||
    !isLandingKey(value) ||
    !availableLandingKeys(workspace.ctx).includes(value)
  ) {
    return { ok: false as const, message: t("saveError") };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("workspace_landing_preference", {
    p_org: workspace.ctx.organization.id,
    p_operation: "save",
    p_route_key: value,
  });
  if (error) return { ok: false as const, message: t("saveError") };
  revalidatePath("/[locale]/app/profile", "page");
  return { ok: true as const, message: t("saved") };
}
