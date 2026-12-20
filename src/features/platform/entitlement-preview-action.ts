"use server";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";
import { entitlementPreview, type EntitlementPreview } from "./entitlement-preview-model";
const input = z.tuple([z.uuid(), z.string().regex(/^[a-z0-9_.-]{1,64}$/), z.enum(["grant", "revoke", "clear"])]);
export async function getEntitlementPreview(
  orgId: string,
  moduleKey: string,
  choice: string,
): Promise<EntitlementPreview | null> {
  const parsed = input.safeParse([orgId, moduleKey, choice]);
  if (!parsed.success) return null;
  try {
    for (const permission of ["organizations.read", "modules.read", "modules.manage", "subscriptions.read"])
      await requirePlatformAction(permission);
    const [p_org, p_module, p_override] = parsed.data;
    const db = await createClient();
    const { data, error } = await db.rpc("preview_platform_module_entitlement", { p_org, p_module, p_override });
    const result = entitlementPreview.safeParse(data);
    return !error && result.success ? result.data : null;
  } catch {
    return null;
  }
}
