"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ team: z.uuid(), leader: z.uuid().nullable(), confirmed: z.literal(true) });
export async function setWorkspaceTeamLeader(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "team.manage")) throw new ActionError("Permission denied.", "forbidden");
    const data = parseInput(schema, input);
    unwrap(
      await (
        await createClient()
      ).rpc("workspace_set_team_leader", {
        p_org: ctx.organization.id,
        p_team: data.team,
        p_user: data.leader,
        p_confirm: data.confirmed,
      }),
      "setWorkspaceTeamLeader",
    );
  });
}
