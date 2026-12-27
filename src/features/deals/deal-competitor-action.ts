"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { parseDealCompetitorDraft } from "./deal-competitor-model";
export type CompetitorStatus = "" | "saved" | "unchanged" | "invalid" | "conflict" | "unavailable";
export async function saveDealCompetitors(
  org: string,
  id: string,
  revision: number,
  _prior: CompetitorStatus,
  form: FormData,
): Promise<CompetitorStatus> {
  const names = parseDealCompetitorDraft(form.get("names"));
  if (
    !z.uuid().safeParse(org).success ||
    !z.uuid().safeParse(id).success ||
    !Number.isInteger(revision) ||
    revision < 0 ||
    revision > 2147483647 ||
    names === null
  )
    return "invalid";
  const workspace = await resolveWorkspace();
  if (
    !workspace.ok ||
    workspace.ctx.organization.id !== org ||
    !can(workspace.ctx, "deals.read") ||
    !canWrite(workspace.ctx, "deals.update") ||
    fieldAccess(workspace.ctx, "deal", "competitors") !== "edit"
  )
    return "unavailable";
  const db = await createClient();
  const { data, error } = await db.rpc("save_workspace_deal_competitors", {
    p_org: org,
    p_deal: id,
    p_expected: revision,
    p_names: names,
  });
  if (error) return "unavailable";
  if (data === "saved") revalidatePath("/[locale]/app/deals/" + id, "page");
  return data === "saved" || data === "unchanged" || data === "invalid" || data === "conflict" ? data : "unavailable";
}
