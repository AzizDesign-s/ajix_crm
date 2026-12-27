"use server";

import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveUpcomingActivityDelivery(
  org: string,
  prior: { enabled: boolean; status?: string },
  form: FormData,
) {
  const access = await resolveWorkspace();
  const choice = form.get("enabled");
  if (
    !access.ok ||
    access.ctx.organization.id !== org ||
    !can(access.ctx, "activities.read") ||
    (choice !== "yes" && choice !== "no")
  )
    return { enabled: prior.enabled, status: "deliveryError" };
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_upcoming_activity_preference", {
    p_org: org,
    p_enabled: choice === "yes",
  });
  return !error && typeof data === "boolean"
    ? { enabled: data, status: "deliverySaved" }
    : { enabled: prior.enabled, status: "deliveryError" };
}
