"use server";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { fiscalSalesTargetInput } from "./fiscal-sales-target-model";

export async function saveFiscalSalesTarget(
  raw: unknown,
): Promise<"saved" | "stale" | "unchanged" | "conflict" | "invalid" | "unavailable"> {
  const p = fiscalSalesTargetInput.safeParse(raw);
  if (!p.success) return "invalid";
  try {
    const ctx = await requirePermission("settings.manage", { write: true });
    if (ctx.organization.id !== p.data.org) return "unavailable";
    const db = await createClient();
    const r = await db.rpc("set_workspace_fiscal_sales_target", {
      p_org: p.data.org,
      p_kind: p.data.kind,
      p_start: p.data.period_start,
      p_end: p.data.period_end,
      p_fiscal_start: p.data.fiscal_start_month,
      p_currency: p.data.currency,
      p_timezone: p.data.timezone,
      p_expected: p.data.expected,
      p_target: p.data.target,
    });
    return !r.error && ["saved", "stale", "unchanged", "conflict"].includes(r.data) ? r.data : "unavailable";
  } catch {
    return "unavailable";
  }
}
