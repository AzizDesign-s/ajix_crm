import { WorkspaceLeadNotice } from "@/features/automation/workspace-lead-notice";
import { workspaceLeadNoticePlan } from "@/features/automation/workspace-lead-notice-action";
import { WorkspaceOverdueNoticeSchedule } from "@/features/automation/workspace-overdue-notice-schedule";
import { workspaceOverdueNoticeSchedule } from "@/features/automation/workspace-overdue-notice-schedule-action";
import { readWorkspaceScheduleDraft } from "@/features/automation/workspace-schedule-draft-action";
import { WorkspaceScheduleDraft } from "@/features/automation/workspace-schedule-draft";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Workflow } from "lucide-react";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/workspace";
import { AutomationEditor } from "../editor";

export default async function EditAutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations("automation");
  const ctx = await requirePermission("automation.manage");
  const supabase = await createClient();
  const { data } = await supabase
    .from("automation_workflows")
    .select("id, name, description, trigger_event, conditions, actions, is_active, max_runs_per_hour")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle();
  if (!data) notFound();
  const scheduleDraft = await readWorkspaceScheduleDraft(ctx.organization.id, id);
  const revision = "revision" in scheduleDraft ? (scheduleDraft.revision ?? 0) : 0;
  const noticeSchedule = await workspaceOverdueNoticeSchedule(ctx.organization.id, id, revision);
  const leadNotice = await workspaceLeadNoticePlan(ctx.organization.id, id);
  return (
    <OptimusCreateFrame
      title={data.name}
      icon={<Workflow />}
      description={t("loopNote")}
      breadcrumbs={
        <Link href="/app/automation" className="text-sm text-primary hover:underline">
          {t("title")}
        </Link>
      }
    >
      <AutomationEditor id={data.id} initial={{ ...data, description: data.description ?? "" }} />
      {data.trigger_event === "lead.assigned" || leadNotice.status === "enabled" ? (
        <WorkspaceLeadNotice org={ctx.organization.id} id={id} zone={ctx.organization.timezone} initial={leadNotice} />
      ) : null}
      <WorkspaceScheduleDraft org={ctx.organization.id} id={id} initial={scheduleDraft} />
      <WorkspaceOverdueNoticeSchedule
        key={revision}
        org={ctx.organization.id}
        id={id}
        revision={revision}
        timezone={ctx.organization.timezone}
        initial={noticeSchedule}
      />
    </OptimusCreateFrame>
  );
}
