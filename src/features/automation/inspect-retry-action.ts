"use server";

import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const states = z.enum([
  "unavailable",
  "not_failed",
  "attempts_exhausted",
  "rule_disabled",
  "rule_changed",
  "external_or_unknown",
  "unknown_effects",
  "missing_snapshot",
  "retry_safety_unverified",
]);

export async function inspectAutomationRetry(org: string, id: string) {
  const access = await resolveWorkspace();
  if (
    !access.ok ||
    access.ctx.organization.id !== org ||
    !canWrite(access.ctx, "automation.manage") ||
    !z.uuid().safeParse(id).success
  )
    return "unavailable";
  const { data, error } = await (
    await createClient()
  ).rpc("preview_workspace_automation_retry", { p_org: org, p_execution: id });
  const parsed = states.safeParse(data);
  return !error && parsed.success ? parsed.data : "unavailable";
}
