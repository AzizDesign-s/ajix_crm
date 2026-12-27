"use server";
import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { designInput, numberingInput } from "./document-settings-model";

export async function saveQuotationNumbering(raw: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const t = await getTranslations("quotationDocumentSettings");
    if (!canWrite(ctx, "settings.manage")) throw new ActionError(t("failed"), "forbidden");
    const data = parseInput(numberingInput, raw);
    const result = await (
      await createClient()
    ).rpc("workspace_quotation_numbering", {
      p_org: ctx.organization.id,
      p_operation: "save",
      p_year: data.year,
      p_digits: data.digits,
      p_next: data.next,
    });
    if (result.error) throw new ActionError(t(result.error.code === "22023" ? "nextTooLow" : "failed"), "unavailable");
    return undefined;
  });
}

export async function saveQuotationDesign(raw: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const t = await getTranslations("quotationDocumentSettings");
    if (!canWrite(ctx, "settings.manage") || !canWrite(ctx, "quotations.manage"))
      throw new ActionError(t("failed"), "forbidden");
    const data = parseInput(designInput, raw);
    const result = await (
      await createClient()
    ).rpc("workspace_save_quotation_design", {
      p_org: ctx.organization.id,
      p_design: data,
    });
    if (result.error) throw new ActionError(t("failed"), "unavailable");
    return undefined;
  });
}
