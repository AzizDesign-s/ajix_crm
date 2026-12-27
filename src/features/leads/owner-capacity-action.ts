"use server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
export async function setLeadOwnerCapacity(input: unknown) {
  const t = await getTranslations("leadOwnerCapacity");
  const values = z
    .object({
      user: z.uuid(),
      capacity: z
        .string()
        .trim()
        .regex(/^\d{0,3}$/),
    })
    .safeParse(input);
  const ctx = await resolveWorkspace();
  if (
    !ctx.ok ||
    !values.success ||
    !ctx.ctx.role.is_superuser ||
    !canWrite(ctx.ctx, "settings.manage") ||
    !canWrite(ctx.ctx, "team.manage")
  )
    return { ok: false as const, error: t("error") };
  const { user, capacity } = values.data;
  const limit = capacity === "" ? null : Number(capacity);
  if (limit !== null && (limit < 1 || limit > 500)) return { ok: false as const, error: t("error") };
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_set_lead_owner_capacity", { p_org: ctx.ctx.organization.id, p_user: user, p_capacity: limit });
  if (error || data === "stale") return { ok: false as const, error: t(data === "stale" ? "stale" : "error") };
  return { ok: true as const, data: undefined, message: t(data === "unchanged" ? "unchanged" : "saved") };
}
