"use server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/permissions";
import { quotationPricingVisible } from "./pdf-model";
export async function changeQuotationCustomerLink(input: unknown) {
  const request = z
    .object({ quote: z.uuid(), version: z.uuid(), intent: z.enum(["issue", "revoke"]) })
    .safeParse(input);
  const workspace = await resolveWorkspace();
  if (
    !request.success ||
    !workspace.ok ||
    !canWrite(workspace.ctx, "quotations.send") ||
    !quotationPricingVisible(workspace.ctx)
  )
    return null;
  const { quote, version, intent } = request.data;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_quotation_response_link", {
    p_org: workspace.ctx.organization.id,
    p_quote: quote,
    p_version: version,
    p_intent: intent,
  });
  if (error) return null;
  if (intent === "revoke") return { revoked: true as const };
  return typeof data === "string" && /^[a-f0-9]{64}$/.test(data) ? { token: data } : null;
}
