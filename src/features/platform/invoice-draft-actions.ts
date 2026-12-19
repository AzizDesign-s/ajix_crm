"use server";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { invoiceDraftSchema } from "./invoice-draft";

export async function saveInvoiceDraft(input: unknown) {
  return runAction(async () => {
    await requirePlatformAction("billing.manage");
    const draft = parseInput(invoiceDraftSchema, input);
    const db = await createClient();
    const result = draft.id
      ? await db.from("billing_invoices").select("organization_id,status,currency").eq("id", draft.id).maybeSingle()
      : await db.from("organizations").select("id,currency").eq("id", draft.organization_id).maybeSingle();
    if (result.error) unwrap(result, "verifyInvoiceRecipient");
    if (!result.data) throw new ActionError("The invoice or organization is no longer available.", "not_found");
    if (
      "status" in result.data &&
      (result.data.status !== "draft" || result.data.organization_id !== draft.organization_id)
    ) {
      throw new ActionError("Only a draft for the original organization can be edited.", "invoice_not_editable");
    }
    const draftId = unwrap(
      await db.rpc("save_invoice", { p: { ...draft, currency: result.data.currency, issue: false } }),
      "saveInvoiceDraft",
    );
    return { id: draftId as string };
  });
}
