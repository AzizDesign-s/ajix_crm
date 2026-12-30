"use server";

import { withStageRequirementMessage } from "./stage-requirement-feedback";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bulkOwnedAction, saveOwnedRecord, softDelete } from "@/features/records/crud";
import { unavailableWorkspaceEdit } from "@/features/records/workspace-record-revision";
import { assertActiveWorkspaceRecord } from "@/features/records/active-workspace-record";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { computeLine } from "@/lib/money";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { dealSchema } from "@/lib/validation/schemas";

export async function saveDeal(input: Record<string, unknown>, id?: string, expectedUpdatedAt?: string) {
  return runAction(async () => {
    if (id) {
      const ctx =
        expectedUpdatedAt === undefined ? await assertActiveWorkspaceRecord("deals", id) : await getWorkspace();
      if (!canWrite(ctx, "deals.update"))
        throw new ActionError("You do not have permission to update this deal.", "forbidden");
      // Stage/pipeline changes go through move_deal_stage so they are validated and recorded.
      const { stage_id: _s, pipeline_id: _p, ...rest } = input;
      const supabase = await createClient();
      let query = supabase
        .from("deals")
        .select("pipeline_id, stage_id")
        .eq("id", z.uuid().parse(id))
        .eq("organization_id", ctx.organization.id);
      if (expectedUpdatedAt !== undefined) query = query.is("deleted_at", null).eq("updated_at", expectedUpdatedAt);
      const { data: current } = await query.maybeSingle();
      if (!current)
        return unavailableWorkspaceEdit(expectedUpdatedAt, {
          client: supabase,
          table: "deals",
          org: ctx.organization.id,
          id,
        });
      return saveOwnedRecord({
        table: "deals",
        entity: "deal",
        prefix: "deals",
        schema: dealSchema,
        input: { ...rest, pipeline_id: current.pipeline_id, stage_id: current.stage_id },
        id,
        expectedUpdatedAt,
        transform: ({ pipeline_id: _a, stage_id: _b, ...data }) => data,
      });
    }
    return withStageRequirementMessage(() =>
      saveOwnedRecord({ table: "deals", entity: "deal", prefix: "deals", schema: dealSchema, input }),
    );
  }, "Deal saved");
}

const moveSchema = z.object({
  dealId: z.string().uuid(),
  stageId: z.string().uuid(),
  lostReason: z.string().trim().max(200).optional(),
  lostNotes: z.string().max(2000).optional(),
});

const winSchema = z.object({
  dealId: z.string().uuid(),
  stageId: z.string().uuid(),
  value: z.coerce.number().min(0).max(999999999999).multipleOf(0.01),
});

export async function moveDealStage(
  dealId: string,
  stageId: string,
  extra?: { lostReason?: string; lostNotes?: string },
) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "deals.update")) throw new ActionError("You do not have permission to move deals.", "forbidden");
    await assertActiveWorkspaceRecord("deals", dealId);
    const data = parseInput(moveSchema, { dealId, stageId, ...extra });
    const supabase = await createClient();
    const result = await withStageRequirementMessage(async () =>
      unwrap(
        await supabase.rpc("move_deal_stage", {
          p_deal_id: data.dealId,
          p_stage_id: data.stageId,
          p_lost_reason: data.lostReason ?? null,
          p_lost_notes: data.lostNotes ?? null,
        }),
        "moveDealStage",
      ),
    );
    revalidatePath(`/[locale]/app/deals/${dealId}`, "page");
    return result as { status: string };
  }, "Deal updated");
}

/** Marks a deal as won, first correcting its value when the agreed amount is different. */
export async function winDeal(
  dealId: string,
  stageId: string,
  finalValue: number | string,
  currentValue?: number | null,
) {
  const value = Number(finalValue);
  if (currentValue !== undefined && Number(currentValue ?? 0) === value) return moveDealStage(dealId, stageId);
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "deals.update")) throw new ActionError("You do not have permission to move deals.", "forbidden");
    await assertActiveWorkspaceRecord("deals", dealId);
    const data = parseInput(winSchema, { dealId, stageId, value: finalValue });
    const supabase = await createClient();
    const result = await withStageRequirementMessage(async () =>
      unwrap(
        await supabase.rpc("win_deal", { p_deal_id: data.dealId, p_stage_id: data.stageId, p_value: data.value }),
        "winDeal",
      ),
    );
    revalidatePath(`/[locale]/app/deals/${dealId}`, "page");
    return result as { status: string };
  }, "Deal updated");
}

export async function reopenDeal(dealId: string, stageId: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("deals", dealId);
    const supabase = await createClient();
    await withStageRequirementMessage(async () =>
      unwrap(
        await supabase.rpc("reopen_deal", {
          p_deal_id: z.string().uuid().parse(dealId),
          p_stage_id: z.string().uuid().parse(stageId),
        }),
        "reopenDeal",
      ),
    );
    return undefined;
  }, "Deal reopened");
}

export async function bulkDealAction(action: string, ids: string[], value?: string) {
  return runAction(() => bulkOwnedAction("deals", "deals", action, ids, value), "Deals updated");
}

export async function deleteDeal(id: string) {
  return runAction(() => softDelete("deals", "deals", id), "Deal deleted");
}

const dealProductSchema = z.object({
  product_id: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1).max(300),
  quantity: z.coerce.number().positive().max(9999999),
  unit_price: z.coerce.number().min(0).max(999999999999),
  discount_percent: z.coerce.number().min(0).max(100).default(0),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
});

export async function addDealProduct(dealId: string, input: unknown) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("deals", dealId);
    const ctx = await getWorkspace();
    const data = parseInput(dealProductSchema, input);
    const supabase = await createClient();
    const line = computeLine({
      quantity: data.quantity,
      unitPrice: data.unit_price,
      discountPercent: data.discount_percent,
      taxRate: data.tax_rate,
    });
    unwrap(
      await supabase.from("deal_products").insert({
        organization_id: ctx.organization.id,
        deal_id: z.string().uuid().parse(dealId),
        ...data,
        line_total: line.total,
      }),
      "addDealProduct",
    );
    return undefined;
  }, "Product added");
}

export async function removeDealProduct(id: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("deal_products", id);
    const supabase = await createClient();
    const { data } = await supabase.from("deal_products").delete().eq("id", z.string().uuid().parse(id)).select("id");
    if (!data?.length) throw new ActionError("You cannot change this deal.", "forbidden");
    return undefined;
  });
}

export async function syncDealValueFromProducts(dealId: string) {
  return runAction(async () => {
    await assertActiveWorkspaceRecord("deals", dealId);
    const supabase = await createClient();
    const { data: lines } = await supabase.from("deal_products").select("line_total").eq("deal_id", dealId);
    const total = (lines ?? []).reduce((sum, l) => sum + Number(l.line_total), 0);
    unwrap(
      await supabase
        .from("deals")
        .update({ value: Math.round(total * 100) / 100 })
        .eq("id", dealId)
        .select("id")
        .single(),
      "syncDealValue",
    );
    return undefined;
  }, "Deal value updated");
}
