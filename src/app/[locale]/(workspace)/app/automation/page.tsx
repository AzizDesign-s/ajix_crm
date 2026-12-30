import { AutomationRetryInspection } from "@/features/automation/retry-inspection";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { automationUsage, automationUsageParts } from "@/features/automation/automation-usage";
import { automationHistoryCopy, executionStatuses, executionTriggers } from "@/features/automation/history-copy";
import { z } from "zod";
import { OptimusTable } from "@/components/platform/optimus-table";
import { workspaceListCopy } from "../workspace-marketing-automation-copy";
import { CircleSlash, Plus, TriangleAlert, Zap, CircleCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { AutomationGate } from "@/features/automation/automation-gate";
import { AutomationTemplateCards } from "@/features/automation/automation-template-cards";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { AutomationRowActions } from "@/features/automation/builder";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, parseListParams, type SearchParams } from "@/lib/list-params";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";

const runHistorySchema = z.object({
  rows: z
    .array(
      z.object({
        id: z.string(),
        workflow_name: z.string(),
        trigger_event: z.string(),
        entity_type: z.string(),
        depth: z.number().int(),
        status: z.enum(executionStatuses),
        attempts: z.number().int(),
        has_rule_snapshot: z.boolean().optional(),
        created_at: z.string(),
        finished_at: z.string().nullable(),
      }),
    )
    .max(100),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
});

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
  const sp = await searchParams;
  const tab = first(sp.tab) === "executions" ? "executions" : "workflows";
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
      description={t("intro")}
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
    const history = automationHistoryCopy(locale);
    const list = parseListParams(sp, { sortable: [], defaultSort: "created_at", filters: ["status"] });
    const status = executionStatuses.find((candidate) => candidate === list.filters.status) ?? null;
    const { data, error } = await supabase.rpc("workspace_automation_run_history", {
      p_org: orgId,
      p_status: status,
      p_search: list.q,
      p_offset: list.from,
      p_limit: list.pageSize,
    });
    const result = runHistorySchema.safeParse(data);
    return (
      <>
        {header}
        {tabs}
        <p className="text-sm text-muted">{history.note}</p>
        {error || !result.success ? (
          <ErrorState title={ui.error} />
        ) : (
          <OptimusTable
            adjustable
            id="workspace-automation-executions"
            columns={[
              { key: "workflow", label: t("title"), required: true },
              { key: "trigger", label: ui.trigger },
              { key: "entity", label: ui.entity },
              { key: "depth", label: ui.depth },
              { key: "status", label: tc("status") },
              { key: "time", label: ui.time },
              { key: "finished", label: history.finished },
              { key: "attempts", label: history.attempts },
              { key: "provenance", label: t("ruleSnapshot") },
              ...(canManage ? [{ key: "retry", label: ui.actions, required: true }] : []),
            ]}
            labels={{ ...ui, empty: history.none }}
            toolbar={
              <AdminListToolbar
                searchPlaceholder={history.search}
                resultCount={result.data.total}
                filters={[
                  {
                    key: "status",
                    label: tc("status"),
                    options: executionStatuses.map((value) => ({ value, label: history.statuses[value] })),
                  },
                ]}
              />
            }
            footer={
              result.data.total > 0 ? (
                <AdminListPagination page={result.data.page} pageSize={list.pageSize} total={result.data.total} />
              ) : null
            }
            rows={result.data.rows.map((r) => {
              const trigger = executionTriggers.find((value) => value === r.trigger_event);
              const entity = Object.keys(history.entities).find((value) => value === r.entity_type);
              return {
                key: r.id,
                cells: {
                  workflow: r.workflow_name,
                  trigger: trigger ? t(`triggers.${trigger}`) : history.unknown,
                  entity: entity ? history.entities[entity as keyof typeof history.entities] : history.unknown,
                  depth: formatNumber(r.depth, locale),
                  status: <StatusBadge status={r.status} label={history.statuses[r.status]} />,
                  time: formatDateTime(r.created_at, locale, tz),
                  finished: formatDateTime(r.finished_at, locale, tz),
                  attempts: formatNumber(r.attempts, locale),
                  provenance:
                    r.has_rule_snapshot === true
                      ? t("ruleSnapshotPinned")
                      : r.has_rule_snapshot === false
                        ? t("ruleSnapshotMissing")
                        : "—",
                  retry:
                    canManage && r.status === "failed" ? (
                      <AutomationRetryInspection id={r.id} organizationId={orgId} />
                    ) : (
                      "—"
                    ),
                },
              };
            })}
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
  const usageRead = canManage ? await supabase.rpc("workspace_automation_usage", { p_org: orgId }) : null;
  const usage = automationUsage.safeParse(usageRead?.error ? null : usageRead?.data);
  const rows = workflows ?? [];
  const runs = (key: "succeeded" | "failed" | "skipped") => {
    if (!usage.success) return null;
    const points = rows
      .map((row) => ({ label: row.name, value: usage.data[row.id]?.[key] ?? 0 }))
      .filter((point) => point.value > 0)
      .sort((a, b) => b.value - a.value);
    return { points, total: points.reduce((sum, point) => sum + point.value, 0) };
  };
  const results = (
    [
      ["succeeded", "progress", <CircleCheck key="i" />],
      ["skipped", "people", <CircleSlash key="i" />],
      ["failed", "time", <TriangleAlert key="i" />],
    ] as const
  ).flatMap(([key, color, icon]) => {
    const result = runs(key);
    return result ? [{ key, color, icon, ...result }] : [];
  });
  const gate =
    canManage && !error ? await AutomationGate({ admin: ctx.role.is_superuser, next: "/app/automation" }) : null;
  return (
    <>
      {header}
      {tabs}
      {gate ? <div className="mb-5">{gate}</div> : null}
      {!error && rows.length ? (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={t("kpi.active")}
            value={formatNumber(rows.filter((row) => row.is_active).length, locale)}
            hint={t("kpi.activeOf", { total: rows.length })}
            icon={<Zap />}
            color="money"
          />
          {results.map(({ key, color, icon, points, total }) => (
            <StatCard
              key={key}
              label={t(`kpi.${key}`)}
              value={formatNumber(total, locale)}
              hint={t(`kpi.${key}Hint`)}
              icon={icon}
              color={color}
              tone={key === "failed" && total > 0 ? "danger" : "default"}
              detail={{
                name: t(`kpi.${key}`),
                explanation: t("kpi.explain"),
                measure: t("kpi.measure"),
                shape: "parts",
                points: points.slice(0, 10),
              }}
            />
          ))}
        </div>
      ) : null}
      {error ? (
        <ErrorState title={ui.error} />
      ) : (
        <OptimusTable
          adjustable
          id="workspace-automation-workflows"
          columns={[
            { key: "name", label: tc("name"), required: true },
            { key: "trigger", label: ui.trigger },
            { key: "steps", label: ui.steps },
            { key: "runs", label: t("runs") },
            ...(usage.success ? [{ key: "month", label: t("usage.title") }] : []),
            { key: "last", label: t("lastRun") },
            { key: "actions", label: ui.actions, required: true },
          ]}
          labels={{ ...ui, empty: t("noWorkflows") }}
          emptyState={<EmptyState title={t("noWorkflows")} />}
          rows={rows.map((w) => ({
            key: w.id,
            cells: {
              name: canManage ? (
                <Link
                  href={`/app/automation/${w.id}`}
                  className="block min-w-32 font-medium text-primary hover:underline"
                >
                  {w.name}
                </Link>
              ) : (
                w.name
              ),
              trigger: (
                <span className="inline-flex items-center gap-1.5">
                  <Zap aria-hidden className="size-3.5 shrink-0 text-primary" />
                  {t(`triggers.${w.trigger_event}` as "triggers.lead.created")}
                </span>
              ),
              steps: Array.isArray(w.actions) ? (
                <span className="flex min-w-44 flex-wrap gap-1">
                  {(w.actions as { type: string }[]).map((a, index) => (
                    <Badge key={index} tone="blue">
                      {t(`actionTypes.${a.type}` as "actionTypes.notify")}
                    </Badge>
                  ))}
                </span>
              ) : (
                "—"
              ),
              runs: formatNumber(w.run_count, locale),
              ...(usage.success
                ? {
                    month: usage.data[w.id]
                      ? automationUsageParts(usage.data[w.id]!)
                          .map((key) => t(`usage.${key}`, { count: usage.data[w.id]![key] }))
                          .join(" · ")
                      : t("usage.none"),
                  }
                : {}),
              last: formatDateTime(w.last_run_at, locale, tz),
              actions: <AutomationRowActions id={w.id} name={w.name} active={w.is_active} canManage={canManage} />,
            },
          }))}
        />
      )}
      {canManage && !error ? (
        <div className="mt-6">
          <AutomationTemplateCards />
        </div>
      ) : null}
      <Disclosure label={t("limits")} className="mt-4">
        <p className="max-w-3xl px-2 text-sm text-muted">{t("loopNote")}</p>
      </Disclosure>
    </>
  );
}
