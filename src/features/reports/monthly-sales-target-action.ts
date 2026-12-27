"use server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
const input = z.object({
  org: z.uuid(),
  month: z.iso.date(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  target: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/),
});
export async function saveMonthlySalesTarget(
  raw: unknown,
): Promise<"saved" | "stale" | "unchanged" | "invalid" | "unavailable"> {
  const p = input.safeParse(raw);
  if (!p.success || Number(p.data.target) <= 0) return "invalid" as const;
  try {
    const ctx = await requirePermission("settings.manage", { write: true });
    if (ctx.organization.id !== p.data.org) return "unavailable" as const;
    const db = await createClient();
    const r = await db.rpc("set_workspace_monthly_sales_target", {
      p_org: p.data.org,
      p_month: p.data.month,
      p_currency: p.data.currency,
      p_target: p.data.target,
    });
    return !r.error && (r.data === "saved" || r.data === "stale" || r.data === "unchanged")
      ? r.data
      : ("unavailable" as const);
  } catch {
    return "unavailable" as const;
  }
}
