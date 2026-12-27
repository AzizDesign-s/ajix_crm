"use server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { spendCurrency, validCampaignSpend } from "./campaign-spend-model";
const schema = z.object({
  campaign: z.uuid(),
  revision: z.number().int().min(0).max(2147483647),
  amount: z.string().max(16).nullable(),
  currency: spendCurrency.nullable(),
});
export async function updateCampaignSpend(input: unknown) {
  const checked = schema.safeParse(input);
  if (!checked.success) return "invalid" as const;
  const p = checked.data;
  if (
    (p.amount === null) !== (p.currency === null) ||
    (p.amount !== null && (!p.currency || !validCampaignSpend(p.amount, p.currency)))
  )
    return "invalid" as const;
  const ctx = await requirePermission("marketing.manage", { write: true });
  const r = await (
    await createClient()
  ).rpc("change_workspace_campaign_spend", {
    p_org: ctx.organization.id,
    p_campaign: p.campaign,
    p_expected: p.revision,
    p_amount: p.amount,
    p_currency: p.currency,
  });
  if (r.error) return r.error.code === "22023" ? ("invalid" as const) : ("failed" as const);
  return z.enum(["saved", "cleared", "conflict"]).safeParse(r.data).data ?? ("failed" as const);
}
