import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { memberNameMap } from "@/features/crm/lookups";
import { ActionError, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { fieldAccess } from "@/lib/permissions";
import type { createClient } from "@/lib/supabase/server";

export const workspaceEditRevision = z.iso.datetime({ offset: true });
type RecordTable = "leads" | "contacts" | "companies" | "deals" | "products";
type Client = Awaited<ReturnType<typeof createClient>>;

/** Who saved the record last, when this person may see that. */
async function lastEditor({ client, table, org, id }: { client: Client; table: RecordTable; org: string; id: string }) {
  const ctx = await getWorkspace();
  const entity = { leads: "lead", contacts: "contact", companies: "company", deals: "deal", products: "product" }[
    table
  ];
  if (ctx.organization.id !== org || fieldAccess(ctx, entity, "updated_by") === "hidden") return null;
  const { data } = await client
    .from(table)
    .select("updated_by")
    .eq("id", id)
    .eq("organization_id", org)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data?.updated_by || data.updated_by === ctx.userId) return null;
  return (await memberNameMap(org)).get(data.updated_by) ?? null;
}

export async function unavailableWorkspaceEdit(
  expected?: string,
  record?: { client: Client; table: RecordTable; org: string; id: string },
): Promise<never> {
  if (expected === undefined) throw new ActionError("Record not found.", "not_found");
  const t = await getTranslations("workspaceRecordRevision");
  const name = record ? await lastEditor(record) : null;
  throw new ActionError(name ? t("changedBy", { name }) : t("changed"), "record_changed");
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
    return unavailableWorkspaceEdit(expected, { client, table, org, id });
  unwrap(result, `update:${table}`);
}
