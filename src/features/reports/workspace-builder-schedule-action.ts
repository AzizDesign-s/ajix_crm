"use server";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { scheduleActionInput, scheduleActionResult } from "./workspace-builder-schedule-model";

export async function changeBuilderSchedule(input: unknown) {
  const parsed = scheduleActionInput.safeParse(input);
  if (!parsed.success) return "failed" as const;
  const ctx = await requirePermission("reports.read");
  const result = await (
    await createClient()
  ).rpc("set_workspace_builder_schedule", {
    p_org: ctx.organization.id,
    p_definition: parsed.data.definition,
    p_enable: parsed.data.enable,
    p_frequency: parsed.data.enable ? parsed.data.frequency : null,
  });
  return result.error ? ("failed" as const) : (scheduleActionResult.safeParse(result.data).data ?? ("failed" as const));
}
