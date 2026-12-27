"use server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { quotationPricingEditable } from "./pdf-model";
export async function lookupQuotationListPrices(input: unknown) {
  const request = z
    .object({
      quote: z.string().uuid().nullable(),
      product: z.string().uuid(),
      currency: z.string().regex(/^[A-Z]{3}$/),
    })
    .safeParse(input);
  const workspace = await resolveWorkspace();
  if (!request.success || !workspace.ok || !quotationPricingEditable(workspace.ctx)) return null;
  const { quote, product, currency } = request.data;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_quotation_list_prices", {
    p_org: workspace.ctx.organization.id,
    p_quote: quote,
    p_product: product,
    p_currency: currency,
  });
  if (error) return null;
  const rows = z
    .array(
      z.object({ list_id: z.string().uuid(), list_name: z.string(), amount: z.string().regex(/^\d{1,12}\.\d{2}$/) }),
    )
    .safeParse(data);
  return rows.success ? rows.data : null;
}
