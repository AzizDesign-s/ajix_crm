"use server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/workspace";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
const input = z.object({
  scope: z.enum(["platform", "workspace"]),
  target: z.uuid(),
  intent: z.enum(["submit", "cancel", "reviewed", "declined"]),
  id: z.uuid().optional(),
  kind: z.enum(["increase", "reduce_at_renewal"]).optional(),
  quantity: z.number().int().min(1).max(100000).optional(),
});
const status = z.enum(["requested", "duplicate", "cancelled", "reviewed", "declined", "not_pending", "unavailable"]);
export async function changeLicenseRequest(raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return "invalid" as const;
  const { scope, target, intent, id, kind, quantity } = parsed.data;
  try {
    const db = await createClient();
    if (scope === "workspace") {
      const ctx = await requirePermission("settings.manage", { write: true });
      if (ctx.organization.id !== target) return "unavailable" as const;
      if (intent === "submit" && kind && quantity) {
        const r = await db.rpc("request_organization_license_change", {
          p_org: target,
          p_kind: kind,
          p_quantity: quantity,
        });
        return r.error ? ("unavailable" as const) : (status.safeParse(r.data).data ?? "unavailable");
      }
      if (intent === "cancel" && id) {
        const r = await db.rpc("cancel_organization_license_change", { p_org: target, p_request: id });
        return r.error ? ("unavailable" as const) : (status.safeParse(r.data).data ?? "unavailable");
      }
    } else if (id && (intent === "reviewed" || intent === "declined")) {
      await requirePlatformAction("subscriptions.manage");
      const r = await db.rpc("review_platform_license_change", {
        p_subscription: target,
        p_request: id,
        p_outcome: intent,
      });
      return r.error ? ("unavailable" as const) : (status.safeParse(r.data).data ?? "unavailable");
    }
    return "invalid" as const;
  } catch {
    return "unavailable" as const;
  }
}
