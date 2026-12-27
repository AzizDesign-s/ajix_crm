"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
const base = z.object({ organization: z.uuid(), invoice: z.uuid() });
const inputSchema = z.union([
  base.extend({
    intent: z.literal("submit"),
    reference: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{3,39}$/i)
      .refine((v) => !/^\d{12,}$/.test(v)),
    date: z.iso.date(),
  }),
  base.extend({ intent: z.enum(["withdrawn", "reviewed", "declined"]), request: z.uuid() }),
]);
const outcomes = z.enum([
  "unavailable",
  "submitted",
  "duplicate",
  "not_pending",
  "withdrawn",
  "reviewed",
  "declined",
  "conflict",
]);
export async function updateInvoiceTransferReference(input: unknown) {
  const checked = inputSchema.safeParse(input);
  if (!checked.success) return "invalid" as const;
  const p = checked.data;
  const db = await createClient();
  const { data, error } = await db.rpc("update_invoice_transfer_reference", {
    p_org: p.organization,
    p_invoice: p.invoice,
    p_intent: p.intent,
    ...(p.intent === "submit" ? { p_reference: p.reference, p_transfer_on: p.date } : { p_request: p.request }),
  });
  if (error)
    return error.code === "42501"
      ? ("forbidden" as const)
      : error.code === "22023" || error.code === "22008"
        ? ("invalid" as const)
        : error.code === "40001"
          ? ("conflict" as const)
          : ("unavailable" as const);
  return outcomes.safeParse(data).data ?? ("unavailable" as const);
}
