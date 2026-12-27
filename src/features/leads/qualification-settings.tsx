import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/ui/feedback";
import type { WorkspaceContext } from "@/lib/permissions";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { LeadReasonConfig } from "./qualification-config";
import { leadReasonRows } from "./qualification-model";

export async function LeadReasonSettings({ ctx }: { ctx: WorkspaceContext }) {
  const [t, client] = await Promise.all([getTranslations("qualification"), createClient()]);
  const { data, error } = await client.rpc("workspace_lead_reasons", {
    p_org: ctx.organization.id,
    p_include_inactive: can(ctx, "settings.manage"),
  });
  const parsed = leadReasonRows.safeParse(data);
  if (error || !parsed.success) return <ErrorState title={t("settingsUnavailable")} />;
  return <LeadReasonConfig org={ctx.organization.id} rows={parsed.data} canManage={canWrite(ctx, "settings.manage")} />;
}

export async function getLeadReasonOptions(org: string, locale: string) {
  const client = await createClient();
  const { data, error } = await client.rpc("workspace_lead_reasons", { p_org: org });
  const parsed = leadReasonRows.safeParse(data);
  return !error && parsed.success
    ? parsed.data.map((r) => ({ value: r.reason_key, label: locale === "ar" ? r.label_ar : r.label_en }))
    : [];
}
