"use server";

import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ employee: z.uuid(), manager: z.uuid().nullable(), confirmed: z.literal(true) });
export async function setWorkspaceReportingManager(input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!can(ctx, "team.read") || !canWrite(ctx, "team.manage"))
      throw new ActionError("Permission denied.", "forbidden");
    const data = parseInput(schema, input);
    unwrap(
      await (
        await createClient()
      ).rpc("workspace_set_reporting_manager", {
        p_org: ctx.organization.id,
        p_staff: data.employee,
        p_manager: data.manager,
        p_confirmed: data.confirmed,
      }),
      "setWorkspaceReportingManager",
    );
  });
}
