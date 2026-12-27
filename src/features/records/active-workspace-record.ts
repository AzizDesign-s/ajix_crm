import "server-only";
import { z } from "zod";
import { ActionError } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

type WorkspaceRecordTable = "leads" | "deals" | "deal_products" | "duplicate_candidates" | "quotations";

/** RLS validates the member's record rights; this additionally binds a mutation to the selected workspace. */
export async function assertActiveWorkspaceRecord(table: WorkspaceRecordTable, id: string) {
  const ctx = await getWorkspace();
  if (ctx.accessLevel !== "write") throw new ActionError("This workspace is read-only.", "forbidden");
  const db = await createClient();
  const record = await db
    .from(table)
    .select("id")
    .eq("id", z.uuid().parse(id))
    .eq("organization_id", ctx.organization.id)
    .maybeSingle();
  if (record.error || !record.data) throw new ActionError("Record not found.", "not_found");
  return ctx;
}
