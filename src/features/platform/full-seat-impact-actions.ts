"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fullSeatImpactSchema } from "./full-seat-impact-model";

const input = z.object({
  scope: z.enum(["workspace", "platform"]),
  target: z.uuid(),
  kind: z.enum(["increase", "reduce_at_renewal"]),
  quantity: z.int().min(1).max(100000),
});
export async function previewFullSeatImpact(raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return null;
  const { scope, target, kind, quantity } = parsed.data;
  const db = await createClient();
  const result = await db.rpc("preview_full_seat_request_impact", {
    p_scope: scope,
    p_target: target,
    p_kind: kind,
    p_quantity: quantity,
  });
  if (result.error) return null;
  return fullSeatImpactSchema.safeParse(result.data).data ?? null;
}
