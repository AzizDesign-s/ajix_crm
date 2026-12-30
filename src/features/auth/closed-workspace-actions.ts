"use server";
import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ organization: z.uuid(), message: z.string().trim().min(5).max(4000) });

/** Writes to AJIX support from a workspace that is closed. The database checks who may, and how often. */
export async function contactFromClosedWorkspace(values: unknown) {
  return runAction(async () => {
    const { organization, message } = parseInput(input, values);
    if (!(await getAccessSummary())) throw new ActionError("Please sign in again.", "unauthenticated");
    const db = await createClient();
    return unwrap(
      await db.rpc("contact_ajix_from_closed_workspace", { p_org: organization, p_message: message }),
    ) as string;
  });
}
