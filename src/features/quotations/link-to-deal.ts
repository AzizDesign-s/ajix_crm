import "server-only";
import { z } from "zod";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

/** The accepted quotation a new deal starts from: only one this person can read that has no deal yet. */
export async function acceptedQuotation(ctx: WorkspaceContext, raw: string | undefined) {
  if (!raw || !z.uuid().safeParse(raw).success) return null;
  const db = await createClient();
  const { data } = await db
    .from("quotations")
    .select("id,title,currency,contact_id,company_id,current_version_id")
    .eq("organization_id", ctx.organization.id)
    .eq("id", raw)
    .eq("customer_status", "accepted")
    .is("deal_id", null)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) return null;
  const { data: version } = await db
    .from("quotation_versions")
    .select("total")
    .eq("organization_id", ctx.organization.id)
    .eq("id", data.current_version_id)
    .maybeSingle();
  return { ...data, total: version ? String(version.total) : "" };
}

/** Row security decides; a quotation that already has a deal is left alone. */
export async function linkQuotationToDeal(ctx: WorkspaceContext, quotation: string, deal: string) {
  if (!canWrite(ctx, "quotations.update")) return false;
  const { data, error } = await (
    await createClient()
  )
    .from("quotations")
    .update({ deal_id: deal })
    .eq("organization_id", ctx.organization.id)
    .eq("id", quotation)
    .is("deal_id", null)
    .select("id");
  return !error && data.length === 1;
}
