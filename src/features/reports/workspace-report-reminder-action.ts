"use server";

import { getTranslations } from "next-intl/server";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { reportFieldsAllowed } from "./field-visibility";
import { reminderChange } from "./workspace-report-reminder-model";

export async function changeReportReminder(input: unknown) {
  const ctx = await requirePermission("reports.read");
  const t = await getTranslations("reportReminders");
  return runAction(async () => {
    const change = parseInput(reminderChange, input);
    if (change.action === "add" && !reportFieldsAllowed(ctx, change.report))
      throw new ActionError(t("failed"), "forbidden");
    const { data, error } = await (
      await createClient()
    ).rpc(
      "workspace_report_reminders",
      change.action === "add"
        ? {
            p_org: ctx.organization.id,
            p_operation: "add",
            p_report: change.report,
            p_days: change.days,
            p_frequency: change.frequency,
          }
        : { p_org: ctx.organization.id, p_operation: "remove", p_id: change.id },
    );
    const status = (data as { status?: string } | null)?.status;
    if (error || status !== "ok") throw new ActionError(t(status === "limit" ? "limit" : "failed"));
  });
}
