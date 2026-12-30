"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { reasonSchema, salesInvoiceSchema, salesInvoiceSettingsSchema, salesPaymentSchema } from "./model";

const denied = "You do not have permission to perform this action.";
const id = (value: string) => parseInput(z.uuid(), value);
/** The dialog has one field, so its own message is shown instead of a general one. */
function checkedReason(value: string) {
  const parsed = reasonSchema.safeParse(value);
  if (!parsed.success) throw new ActionError(parsed.error.issues[0]!.message, "validation");
  return parsed.data;
}
const refresh = () => revalidatePath("/[locale]/app/invoices", "layout");

/** The database repeats every check, including who owns the invoice. */
async function allowed(permission: string) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, permission)) throw new ActionError(denied, "forbidden");
  return { ctx, db: await createClient() };
}

export async function saveSalesInvoiceAction(invoice: string | null, input: unknown) {
  return runAction(async () => {
    const { ctx, db } = await allowed(invoice ? "quotations.update" : "quotations.create");
    const data = parseInput(salesInvoiceSchema, input);
    const saved = unwrap(
      await db.rpc("save_sales_invoice", {
        p_org: ctx.organization.id,
        p_invoice: invoice ? id(invoice) : null,
        p_payload: data,
      }),
      "saveSalesInvoice",
    ) as string;
    refresh();
    return { id: saved };
  }, "Draft saved");
}

export async function invoiceQuotationAction(quotation: string) {
  return runAction(async () => {
    const { db } = await allowed("quotations.create");
    const created = unwrap(
      await db.rpc("create_sales_invoice_from_quotation", { p_quotation: id(quotation) }),
      "invoiceQuotation",
    ) as string;
    refresh();
    revalidatePath(`/[locale]/app/quotations/${quotation}`, "page");
    return { id: created };
  });
}

export async function issueSalesInvoiceAction(invoice: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "quotations.send") && !canWrite(ctx, "quotations.approve"))
      throw new ActionError(denied, "forbidden");
    const db = await createClient();
    unwrap(await db.rpc("issue_sales_invoice", { p_invoice: id(invoice) }), "issueSalesInvoice");
    refresh();
    return undefined;
  });
}

export async function recordSalesPaymentAction(invoice: string, input: unknown) {
  return runAction(async () => {
    const { db } = await allowed("quotations.approve");
    const data = parseInput(salesPaymentSchema, input);
    unwrap(await db.rpc("record_sales_payment", { p_invoice: id(invoice), p_payload: data }), "recordSalesPayment");
    refresh();
    return undefined;
  });
}

export async function removeSalesPaymentAction(payment: string, reason: string) {
  return runAction(async () => {
    const { db } = await allowed("quotations.approve");
    const p_reason = checkedReason(reason);
    unwrap(await db.rpc("remove_sales_payment", { p_payment: id(payment), p_reason }), "removeSalesPayment");
    refresh();
    return undefined;
  });
}

export async function voidSalesInvoiceAction(invoice: string, reason: string) {
  return runAction(async () => {
    const { db } = await allowed("quotations.approve");
    const p_reason = checkedReason(reason);
    const { error } = await db.rpc("void_sales_invoice", { p_invoice: id(invoice), p_reason });
    unwrap({ data: true, error }, "voidSalesInvoice");
    refresh();
    return undefined;
  });
}

export async function deleteSalesInvoiceDraftAction(invoice: string) {
  return runAction(async () => {
    const { db } = await allowed("quotations.update");
    const { error } = await db.rpc("delete_sales_invoice_draft", { p_invoice: id(invoice) });
    unwrap({ data: true, error }, "deleteSalesInvoiceDraft");
    refresh();
    return undefined;
  });
}

export async function saveSalesInvoiceSettingsAction(input: unknown) {
  return runAction(async () => {
    const { ctx, db } = await allowed("settings.manage");
    const data = parseInput(salesInvoiceSettingsSchema, input);
    const { error } = await db.rpc("save_sales_invoice_settings", { p_org: ctx.organization.id, p_settings: data });
    unwrap({ data: true, error }, "saveSalesInvoiceSettings");
    refresh();
    return undefined;
  });
}
