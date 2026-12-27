"use server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ definition: z.uuid(), request: z.uuid() });
export async function recordBuilderRun(value: unknown) {
  const p = input.safeParse(value);
  if (!p.success) return false;
  const ctx = await requirePermission("reports.read");
  const result = await (
    await createClient()
  ).rpc("record_workspace_builder_run", {
    p_org: ctx.organization.id,
    p_definition: p.data.definition,
    p_request_id: p.data.request,
  });
  return !result.error && (result.data === "recorded" || result.data === "already_recorded");
}
