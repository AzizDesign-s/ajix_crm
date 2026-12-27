"use server";

import { createClient } from "@/lib/supabase/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { z } from "zod";

export async function workspaceOverdueNoticeSchedule(
  org: string,
  workflow: string,
  revision: number,
  enabled?: boolean,
) {
  const access = await resolveWorkspace();
  if (!access.ok || access.ctx.organization.id !== org || !z.uuid().safeParse(workflow).success)
    return { status: "unsupported" } as const;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_overdue_notice_schedule", {
    p_org: org,
    p_workflow: workflow,
    p_revision: revision,
    ...(enabled === undefined ? {} : { p_enable: enabled }),
  });
  const result = z
    .discriminatedUnion("status", [
      z.object({ status: z.literal("active"), next_at: z.string(), expires_at: z.string() }),
      z.object({ status: z.enum(["off", "occupied", "busy", "unsupported"]) }),
    ])
    .safeParse(data);
  return !error && result.success ? result.data : ({ status: "unsupported" } as const);
}
