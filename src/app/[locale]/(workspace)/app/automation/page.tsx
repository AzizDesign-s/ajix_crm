import { OptimusTable } from "@/components/platform/optimus-table";
import { workspaceListCopy } from "../workspace-marketing-automation-copy";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/ui/badge";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { AutomationRowActions } from "@/features/automation/builder";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("automation");
  return { title: t("title") };
}

export default async function AutomationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ui = workspaceListCopy(locale);
  const ctx = await requirePermission("automation.manage");
  const t = await getTranslations("automation");
  const tc = await getTranslations("common");
  const tab = first((await searchParams).tab) === "executions" ? "executions" : "workflows";
  const supabase = await createClient();
  const orgId = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const canManage = canWrite(ctx, "automation.manage");

  const tabs = (
    <LinkTabs
      active={tab}
      tabs={[
        { key: "workflows", label: t("title"), href: "/app/automation" },
        { key: "executions", label: t("executions"), href: "/app/automation?tab=executions" },
      ]}
    />
  );
  const header = (
    <PageHeader
      title={t("title")}
      description={t("loopNote")}
      actions={
        canManage ? (
          <Link href="/app/automation/new" className={buttonClass()}>
            <Plus />
            {t("new")}
          </Link>
        ) : undefined
      }
    />
  );

  if (tab === "executions") {
    const [{ data: runs, error: runsError }, { data: flows, error: flowsError }] = await Promise.all([
      supabase
        .from("automation_executions")
        .select("id, workflow_id, trigger_event, entity_type, entity_id, depth, status, error, created_at, finished_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase.from("automation_workflows").select("id, name").eq("organization_id", orgId),
    ]);
    const names = new Map((flows ?? []).map((f) => [f.id, f.name]));
    return (
      <>
        {header}
        {tabs}
        {runsError || flowsError ? (
          <ErrorState title={ui.error} />
        ) : (
          <OptimusTable
            id="workspace-automation-executions"
            columns={[
              { key: "workflow", label: t("title"), required: true },
              { key: "trigger", label: ui.trigger },
              { key: "entity", label: ui.entity },
              { key: "depth", label: ui.depth },
              { key: "status", label: tc("status") },
              { key: "time", label: ui.time },
              { key: "error", label: ui.issue },
            ]}
            labels={{ ...ui, empty: tc("noData") }}
            rows={(runs ?? []).map((r) => ({
              key: r.id,
              cells: {
                workflow: names.get(r.workflow_id) ?? "-",
                trigger: t(`triggers.${r.trigger_event}` as "triggers.lead.created"),
                entity: r.entity_type,
                depth: formatNumber(r.depth, locale),
                status: <StatusBadge status={r.status} label={r.status} />,
                time: formatDateTime(r.created_at, locale, tz),
                error: r.error ? <span className="max-w-72 break-words text-danger">{r.error}</span> : "-",
              },
            }))}
          />
        )}
      </>
    );
  }

  const { data: workflows, error } = await supabase
    .from("automation_workflows")
    .select("id, name, trigger_event, is_active, run_count, last_run_at, actions")
    .eq("organization_id", orgId)
    .order("created_at");
  return (
    <>
      {header}
      {tabs}
      {error ? (
        <ErrorState title={ui.error} />
      ) : (
        <OptimusTable
          id="workspace-automation-workflows"
          columns={[
            { key: "name", label: tc("name"), required: true },
            { key: "trigger", label: ui.trigger },
            { key: "steps", label: ui.steps },
            { key: "runs", label: t("runs") },
            { key: "last", label: t("lastRun") },
            { key: "actions", label: ui.actions, required: true },
          ]}
          labels={{ ...ui, empty: t("noWorkflows") }}
          rows={(workflows ?? []).map((w) => ({
            key: w.id,
            cells: {
              name: canManage ? (
                <Link href={`/app/automation/${w.id}`} className="font-medium text-primary hover:underline">
                  {w.name}
                </Link>
              ) : (
                w.name
              ),
              trigger: t(`triggers.${w.trigger_event}` as "triggers.lead.created"),
              steps: Array.isArray(w.actions)
                ? (w.actions as { type: string }[])
                    .map((a) => t(`actionTypes.${a.type}` as "actionTypes.notify"))
                    .join(", ")
                : "-",
              runs: formatNumber(w.run_count, locale),
              last: formatDateTime(w.last_run_at, locale, tz),
              actions: <AutomationRowActions id={w.id} active={w.is_active} canManage={canManage} />,
            },
          }))}
        />
      )}
    </>
  );
}
