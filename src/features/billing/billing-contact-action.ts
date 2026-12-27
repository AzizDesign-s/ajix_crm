"use server";

import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { billingContactChange } from "./billing-contact-model";

export async function saveBillingContact(input: unknown) {
  return runAction(async () => {
    const d = parseInput(billingContactChange, input);
    const t = await getTranslations("billingContact");
    const ctx = await getWorkspace();
    if (ctx.organization.id !== d.org || !canWrite(ctx, "settings.manage"))
      throw new ActionError(t("failed"), "forbidden");
    const { error } = await (
      await createClient()
    ).rpc("workspace_billing_contact", { p_org: d.org, p_save: true, p_contact: d.contact });
    if (error) throw new ActionError(t("failed"), "forbidden");
    return undefined;
  });
}
