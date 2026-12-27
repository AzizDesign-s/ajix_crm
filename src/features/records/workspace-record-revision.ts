import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, unwrap } from "@/lib/actions";
import type { createClient } from "@/lib/supabase/server";

export const workspaceEditRevision = z.iso.datetime({ offset: true });
type RecordTable = "leads" | "contacts" | "companies" | "deals" | "products";
type Client = Awaited<ReturnType<typeof createClient>>;

export async function unavailableWorkspaceEdit(expected?: string): Promise<never> {
  if (expected === undefined) throw new ActionError("Record not found.", "not_found");
  const t = await getTranslations("workspaceRecordRevision");
  throw new ActionError(t("changed"), "record_changed");
}

/** The expected timestamp is read when the edit page loads, not from form values. */
export async function updateWorkspaceRecordVersion(
  client: Client,
  table: RecordTable,
  org: string,
  id: string,
  payload: Record<string, unknown>,
  expected?: string,
) {
  let query = client.from(table).update(payload).eq("id", z.uuid().parse(id)).eq("organization_id", org);
  if (expected === undefined) {
    unwrap(await query.select("id").single(), `update:${table}`);
    return;
  }
  const revision = workspaceEditRevision.safeParse(expected);
  if (!revision.success) return unavailableWorkspaceEdit(expected);
  query = query.is("deleted_at", null).eq("updated_at", revision.data);
  const result = await query.select("id").maybeSingle();
  if ((!result.error && !result.data) || result.error?.code === "PGRST116" || result.error?.code === "40001")
    return unavailableWorkspaceEdit(expected);
  unwrap(result, `update:${table}`);
}
