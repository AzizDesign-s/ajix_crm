import "server-only";
import { z } from "zod";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const meetingInvitations = z
  .array(
    z.object({
      id: z.uuid(),
      subject: z.string(),
      start_at: z.string(),
      end_at: z.string().nullable(),
      all_day: z.boolean(),
      status: z.string(),
      owner_id: z.uuid().nullable(),
      can_open: z.boolean(),
    }),
  )
  .max(300);

/** Meetings this person was added to. An empty list when the database cannot answer yet. */
export async function readMeetingInvitations(ctx: WorkspaceContext, from: string, to: string) {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_my_meeting_invitations", { p_org: ctx.organization.id, p_from: from, p_to: to });
  const parsed = meetingInvitations.safeParse(error ? null : data);
  return parsed.success ? parsed.data : [];
}
