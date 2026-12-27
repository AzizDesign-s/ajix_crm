"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const readWorkspaceScheduleDraft = async (
  org: string,
  id: string,
  cadence?: string,
  wall?: string,
  week?: number,
) => {
  const access = await resolveWorkspace();
  if (
    !access.ok ||
    access.ctx.organization.id !== org ||
    !canWrite(access.ctx, "automation.manage") ||
    (await getAccessSummary())?.aal !== "aal2" ||
    !z.uuid().safeParse(id).success
  )
    return { status: "unavailable" } as const;
  if (cadence && (!["daily", "weekly"].includes(cadence) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(wall ?? "")))
    return { status: "invalid" } as const;
  const db = await createClient();
  const { data, error } = await db.rpc("workspace_workflow_schedule_draft", {
    p_org: org,
    p_workflow: id,
    ...(cadence ? { p_cadence: cadence, p_wall: wall, p_weekday: cadence === "weekly" ? week : null } : {}),
  });
  const parsed = z
    .object({
      status: z.enum(["empty", "draft", "changed", "unsupported", "limit"]),
      revision: z.number().int().optional(),
      timezone: z.string().optional(),
      next_candidate: z.string().nullable().optional(),
    })
    .safeParse(data);
  return !error && parsed.success
    ? parsed.data
    : ({ status: error?.code === "22023" ? "invalid" : "unavailable" } as const);
};

export async function saveWorkspaceScheduleDraft(
  org: string,
  id: string,
  _previous: Awaited<ReturnType<typeof readWorkspaceScheduleDraft>>,
  form: FormData,
) {
  const result = await readWorkspaceScheduleDraft(
    org,
    id,
    String(form.get("cadence") ?? ""),
    String(form.get("wall") ?? ""),
    Number(form.get("weekday")),
  );
  if (result.status === "draft") revalidatePath("/[locale]/app/automation/[id]", "page");
  return result;
}

export async function previewWorkspaceScheduleTargets(org: string, id: string, revision: number) {
  const access = await resolveWorkspace();
  if (
    !access.ok ||
    access.ctx.organization.id !== org ||
    !canWrite(access.ctx, "automation.manage") ||
    (await getAccessSummary())?.aal !== "aal2" ||
    !z.uuid().safeParse(id).success ||
    !Number.isInteger(revision) ||
    revision < 1 ||
    revision > 12
  )
    return { status: "unavailable" } as const;
  const db = await createClient();
  const { data, error } = await db.rpc("preview_workspace_schedule_targets", {
    p_org: org,
    p_workflow: id,
    p_revision: revision,
  });
  const parsed = z
    .discriminatedUnion("status", [
      z.object({
        status: z.literal("preview"),
        targets: z.array(z.object({ id: z.uuid(), subject: z.string(), due_at: z.string() })).max(20),
      }),
      z.object({ status: z.literal("changed") }),
      z.object({ status: z.literal("unsupported") }),
    ])
    .safeParse(data);
  return !error && parsed.success ? parsed.data : ({ status: "unavailable" } as const);
}
