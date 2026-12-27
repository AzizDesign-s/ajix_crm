"use server";
import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
export async function saveTeamSalesTarget(input: unknown) {
  const ctx = await resolveWorkspace();
  const parsed = z
    .object({
      team: z.uuid(),
      kind: z.enum(["team", "department", "branch"]).default("team"),
      month: z.iso.date(),
      currency: z.string().regex(/^[A-Z]{3}$/),
      amount: z
        .string()
        .trim()
        .regex(/^\d{1,12}(\.\d{1,2})?$/),
    })
    .safeParse(input);
  const t = await getTranslations(`${parsed.data?.kind ?? "team"}SalesTargets`);
  if (!ctx.ok || !parsed.success || !canWrite(ctx.ctx, "settings.manage") || !canWrite(ctx.ctx, "team.manage"))
    return { ok: false as const, error: t("error") };
  const { team, month, currency, amount, kind } = parsed.data;
  const db = await createClient();
  const args = { p_org: ctx.ctx.organization.id, p_month: month, p_currency: currency, p_target: amount };
  const { data, error } =
    kind === "team"
      ? await db.rpc("set_workspace_team_sales_target", { ...args, p_team: team })
      : kind === "branch"
        ? await db.rpc("set_workspace_branch_sales_target", { ...args, p_branch: team })
        : await db.rpc("set_workspace_department_sales_target", { ...args, p_department: team });
  if (error || data === "stale") return { ok: false as const, error: t(data === "stale" ? "stale" : "error") };
  return { ok: true as const, data: undefined, message: t(data === "unchanged" ? "unchanged" : "saved") };
}
