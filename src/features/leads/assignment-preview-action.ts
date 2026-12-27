"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { assignmentPoolArguments, assignmentPoolValue, parseAssignmentPool } from "./assignment-pool-model";

const confirmation = z.object({
  candidate: z.uuid(),
  existing: z.uuid().nullable(),
  revision: z.string().regex(/^\d{1,18}$/),
  ceiling: z.number().int().min(1).max(500),
  algorithm: z.enum(["least_load", "round_robin"]).default("least_load"),
  pool: z.string().default(""),
});
export type LeadOwnerPreview =
  | { status: "idle" | "invalid" | "unavailable" | "no_candidate" | "assigned" | "stale" }
  | { status: "suggested"; name: string; confirmation?: z.infer<typeof confirmation> };

export async function previewLeadOwner(
  org: string,
  id: string,
  prior: LeadOwnerPreview,
  form: FormData,
): Promise<LeadOwnerPreview> {
  const ctx = await resolveWorkspace();
  if (
    !ctx.ok ||
    ctx.ctx.organization.id !== org ||
    !canWrite(ctx.ctx, "leads.assign") ||
    !z.uuid().safeParse(id).success
  )
    return { status: "unavailable" };
  const pool = parseAssignmentPool(form.get("pool"));
  if (pool === undefined) return { status: "unavailable" };
  if (form.get("confirm") === "yes") {
    const expected = confirmation.safeParse(prior.status === "suggested" ? prior.confirmation : null);
    if (!expected.success || !ctx.ctx.role.is_superuser) return { status: "unavailable" };
    const submittedAlgorithm = form.get("algorithm") === "round_robin" ? "round_robin" : "least_load";
    const unit = submittedAlgorithm === "round_robin" ? pool : null;
    if (
      expected.data.algorithm !== submittedAlgorithm ||
      expected.data.ceiling !== Number(form.get("capacity")) ||
      expected.data.pool !== assignmentPoolValue(unit)
    )
      return { status: "stale" };
    const { data, error } = await (
      await createClient()
    ).rpc(
      unit
        ? "confirm_workspace_lead_unit_round_robin"
        : expected.data.algorithm === "round_robin"
          ? "confirm_workspace_lead_round_robin"
          : "confirm_workspace_lead_suggestion",
      {
        p_org: org,
        p_lead: id,
        p_expected_owner: expected.data.existing,
        p_expected_candidate: expected.data.candidate,
        p_ceiling: expected.data.ceiling,
        p_generation: expected.data.revision,
        ...(unit ? assignmentPoolArguments(unit) : {}),
      },
    );
    if (error) return { status: "unavailable" };
    if (data !== "assigned") return { status: "stale" };
    revalidatePath("/[locale]/app/leads", "page");
    revalidatePath("/[locale]/app/leads/[id]", "page");
    return { status: "assigned" };
  }
  const algorithm = form.get("algorithm") === "round_robin" ? "round_robin" : "least_load";
  if (algorithm === "round_robin" && !ctx.ctx.role.is_superuser) return { status: "unavailable" };
  const unit = algorithm === "round_robin" ? pool : null;
  const ceiling = Number(form.get("capacity"));
  if (!Number.isInteger(ceiling) || ceiling < 1 || ceiling > 500) return { status: "invalid" };
  const { data, error } = await (
    await createClient()
  ).rpc(
    unit
      ? "preview_workspace_lead_unit_round_robin"
      : algorithm === "round_robin"
        ? "preview_workspace_lead_round_robin"
        : "preview_workspace_lead_assignment",
    { p_org: org, p_lead: id, p_ceiling: ceiling, ...(unit ? assignmentPoolArguments(unit) : {}) },
  );
  if (error) return { status: "unavailable" };
  if (data?.status === "no_candidate") return { status: "no_candidate" };
  if (data?.status !== "suggested" || typeof data.name !== "string") return { status: "unavailable" };
  const prepared = confirmation.safeParse({
    candidate: data.candidate_id,
    existing: data.source_owner,
    revision: data.generation,
    algorithm,
    ceiling,
    pool: assignmentPoolValue(unit),
  });
  return { status: "suggested", name: data.name, confirmation: prepared.success ? prepared.data : undefined };
}
