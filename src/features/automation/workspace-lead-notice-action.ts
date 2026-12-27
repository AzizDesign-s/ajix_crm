"use server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

export async function workspaceLeadNoticePlan(org: string, workflow: string, enabled?: boolean) {
  const access = await resolveWorkspace();
  if (!access.ok || access.ctx.organization.id !== org || !z.uuid().safeParse(workflow).success)
    return { status: "unsupported" } as const;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_lead_notice_plan", {
    p_org: org,
    p_workflow: workflow,
    ...(enabled === undefined ? {} : { p_enable: enabled }),
  });
  const result = z
    .discriminatedUnion("status", [
      z.object({ status: z.literal("enabled"), expires_at: z.string() }),
      z.object({ status: z.enum(["off", "busy", "occupied", "unsupported"]) }),
    ])
    .safeParse(data);
  return !error && result.success ? result.data : ({ status: "unsupported" } as const);
}
