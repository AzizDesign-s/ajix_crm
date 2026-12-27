"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { reportFieldsAllowed } from "./field-visibility";
import { savedCustomReportHref } from "./workspace-report-range-model";
import { savedReportHref } from "./workspace-saved-report-model";

export async function changeWorkspaceSavedReport(input: unknown) {
  const t = await getTranslations("workspaceSavedReports");
  const ctx = await requirePermission("reports.read");
  const parsed = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("save"),
        name: z.string().trim().min(1).max(50),
        report: z.string(),
        days: z.number(),
      }),
      z.strictObject({
        action: z.literal("saveCustom"),
        name: z.string().trim().min(1).max(50),
        report: z.string(),
        from: z.string().length(10),
        to: z.string().length(10),
      }),
      z.object({ action: z.literal("delete"), id: z.string().uuid() }),
    ])
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: t("error") };
  const data = parsed.data;
  const supabase = await createClient();
  if (data.action === "save" && (!savedReportHref(data.report, data.days) || !reportFieldsAllowed(ctx, data.report))) {
    return { ok: false as const, error: t("error") };
  }
  if (
    data.action === "saveCustom" &&
    (!savedCustomReportHref(data.report, data.from, data.to) || !reportFieldsAllowed(ctx, data.report))
  ) {
    return { ok: false as const, error: t("error") };
  }
  const { error } =
    data.action === "save"
      ? await supabase.rpc("workspace_save_report", {
          p_org: ctx.organization.id,
          p_name: data.name,
          p_kind: data.report,
          p_days: data.days,
        })
      : data.action === "saveCustom"
        ? await supabase.rpc("workspace_save_custom_report", {
            p_org: ctx.organization.id,
            p_name: data.name,
            p_kind: data.report,
            p_start: data.from,
            p_end: data.to,
          })
        : await supabase.rpc("workspace_delete_saved_report", { p_org: ctx.organization.id, p_id: data.id });
  return error ? { ok: false as const, error: t("error") } : { ok: true as const, data: undefined };
}
