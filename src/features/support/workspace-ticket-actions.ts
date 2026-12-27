"use server";
import { z } from "zod";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

const input = z.object({ organization: z.uuid(), ticket: z.uuid(), expected: z.iso.datetime({ offset: true }) });
export async function reopenWorkspaceTicket(args: unknown) {
  const parsed = input.safeParse(args);
  if (!parsed.success) return "invalid" as const;
  const ctx = await getWorkspace();
  if (ctx.organization.id !== parsed.data.organization || ctx.accessLevel !== "write") return "forbidden" as const;
  const db = await createClient();
  const result = await db.rpc("reopen_workspace_support_ticket", {
    p_org: parsed.data.organization,
    p_ticket: parsed.data.ticket,
    p_expected: parsed.data.expected,
  });
  if (result.error)
    return result.error.code === "42501"
      ? ("forbidden" as const)
      : result.error.code === "40001"
        ? ("conflict" as const)
        : ("unavailable" as const);
  return result.data === "reopened"
    ? ("reopened" as const)
    : result.data === "conflict"
      ? ("conflict" as const)
      : ("unavailable" as const);
}
