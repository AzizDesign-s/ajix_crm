"use server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/errors";
const input = z.object({
  subscription: z.uuid(),
  version: z.uuid(),
  license: z.enum(["lite", "billing"]),
  expected: z.number().int().nonnegative().nullable(),
  quantity: z.number().int().min(0).max(100000),
  confirmed: z.literal(true),
});
export async function prepareRestrictedCapacity(value: unknown): Promise<ActionResult<undefined>> {
  const t = await getTranslations("restrictedCapacity");
  const p = input.safeParse(value);
  if (!p.success) return { ok: false, code: "validation", error: t("failed") };
  try {
    await requirePlatformAction("subscriptions.manage");
    const db = await createClient();
    const r = await db.rpc("prepare_restricted_license_capacity", {
      p_subscription: p.data.subscription,
      p_version: p.data.version,
      p_license: p.data.license,
      p_expected: p.data.expected,
      p_quantity: p.data.quantity,
      p_confirm: p.data.confirmed,
    });
    if (r.error || !["prepared", "unchanged"].includes(String(r.data)))
      return { ok: false, code: "rule", error: r.data === "conflict" ? t("conflict") : t("failed") };
    return { ok: true, data: undefined, message: t("saved") };
  } catch {
    return { ok: false, code: "forbidden", error: t("failed") };
  }
}
