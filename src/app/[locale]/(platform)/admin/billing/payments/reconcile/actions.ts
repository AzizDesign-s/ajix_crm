"use server";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import {
  matchStatus,
  statementEntry,
  statementIdentity,
  type ReconciliationState,
} from "@/features/platform/payment-reconciliation";

export async function compareStatementEntry(
  _previous: ReconciliationState,
  data: FormData,
): Promise<ReconciliationState> {
  await requirePlatform("billing.read");
  const entry = statementEntry(
    Object.fromEntries(["invoice", "currency", "amount", "date"].map((key) => [key, data.get(key)])),
  );
  if (!entry) return { status: "invalid" };
  const db = await createClient();
  if (data.get("intent") === "confirm") {
    await requirePlatform("billing.manage");
    const identity = statementIdentity(data.get("source"), data.get("line"));
    if (!identity || data.get("reviewed") !== "on") return { status: "invalid_confirmation" };
    const result = await db.rpc("confirm_platform_payment_reconciliation", {
      p_invoice: entry.invoice,
      p_currency: entry.currency,
      p_amount: Number(entry.decimal),
      p_paid_on: entry.date,
      p_source: identity.account,
      p_line: identity.identifier,
    });
    const status = result.data;
    if (
      !result.error &&
      (status === "confirmed" ||
        status === "already_confirmed" ||
        status === "conflict" ||
        status === "none" ||
        status === "ambiguous")
    )
      return { status };
    return { status: "unavailable" };
  }

  const { data: rows, error } = await db
    .from("billing_payments")
    .select("id,billing_invoices!inner(invoice_number,currency)")
    .eq("billing_invoices.invoice_number", entry.invoice)
    .eq("billing_invoices.currency", entry.currency)
    .eq("paid_on", entry.date)
    .eq("amount", entry.decimal)
    .limit(2);
  return { status: error || !rows ? "unavailable" : matchStatus(rows.length) };
}
