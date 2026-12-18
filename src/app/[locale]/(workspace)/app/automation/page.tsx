import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/ui/badge";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { AutomationRowActions } from "@/features/automation/builder";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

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
    const [{ data: runs }, { data: flows }] = await Promise.all([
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
        <Card>
          <ul className="divide-y divide-border">
            {(runs ?? []).length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
            ) : null}
            {(runs ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{names.get(r.workflow_id) ?? "—"}</p>
                  <p className="text-xs text-muted">
                    {t(`triggers.${r.trigger_event}` as "triggers.lead.created")} · {r.entity_type} · depth {r.depth}
                    {r.error ? ` · ${r.error}` : ""}
                  </p>
                </div>
                <StatusBadge status={r.status} label={r.status} />
                <span className="text-xs text-muted">{formatDateTime(r.created_at, locale, tz)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </>
    );
  }

  const { data: workflows } = await supabase
    .from("automation_workflows")
    .select("id, name, trigger_event, is_active, run_count, last_run_at, actions")
    .eq("organization_id", orgId)
    .order("created_at");
  return (
    <>
      {header}
      {tabs}
      {(workflows ?? []).length === 0 ? (
        <EmptyState title={t("title")} body={t("noWorkflows")} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {(workflows ?? []).map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  {canManage ? (
                    <Link href={`/app/automation/${w.id}`} className="text-sm font-medium hover:underline">
                      {w.name}
                    </Link>
                  ) : (
                    <p className="text-sm font-medium">{w.name}</p>
                  )}
                  <p className="text-xs text-muted">
                    {t(`triggers.${w.trigger_event}` as "triggers.lead.created")} →{" "}
                    {(w.actions as { type: string }[])
                      .map((a) => t(`actionTypes.${a.type}` as "actionTypes.notify"))
                      .join(", ")}
                  </p>
                </div>
                <span className="text-xs text-muted">
                  {t("runs")}: {w.run_count} · {t("lastRun")}: {formatDateTime(w.last_run_at, locale, tz)}
                </span>
                <AutomationRowActions id={w.id} active={w.is_active} canManage={canManage} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
