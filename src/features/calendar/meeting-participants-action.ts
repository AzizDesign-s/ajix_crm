"use server";

import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { can, canWrite, fieldAccess } from "@/lib/permissions";
import { z } from "zod";

export async function meetingParticipants(
  meeting: string,
  operation: "list" | "search" | "add" | "remove",
  input?: string,
) {
  const access = await resolveWorkspace();
  if (
    !access.ok ||
    !can(access.ctx, "calendar.read") ||
    !can(access.ctx, "activities.read") ||
    !z.uuid().safeParse(meeting).success ||
    ["id", "type", "status", "owner_id", "participants"].some(
      (field) => fieldAccess(access.ctx, "activity", field) === "hidden",
    ) ||
    fieldAccess(access.ctx, "profile", "full_name") === "hidden" ||
    fieldAccess(access.ctx, "employee", "full_name") === "hidden" ||
    (operation !== "list" &&
      (!canWrite(access.ctx, "activities.update") || fieldAccess(access.ctx, "activity", "participants") !== "edit"))
  )
    return { status: "unavailable" } as const;
  if ((operation === "add" || operation === "remove") && !z.uuid().safeParse(input).success)
    return { status: "invalid" } as const;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_meeting_participants", {
    p_org: access.ctx.organization.id,
    p_meeting: meeting,
    p_operation: operation,
    ...(operation === "search" ? { p_search: input } : {}),
    ...(operation === "add" || operation === "remove" ? { p_user: input } : {}),
  });
  const rows = z.array(z.object({ id: z.uuid(), name: z.string().min(1) })).max(25);
  const result = z
    .discriminatedUnion("status", [
      z.object({ status: z.literal("listed"), can_edit: z.boolean(), rows }),
      z.object({ status: z.literal("matches"), rows }),
      z.object({ status: z.enum(["saved", "invalid", "limit"]) }),
    ])
    .safeParse(data);
  return !error && result.success ? result.data : ({ status: "unavailable" } as const);
}
