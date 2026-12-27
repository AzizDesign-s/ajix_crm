import { leadSourceFieldsVisible } from "@/features/reports/field-visibility";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { dashboardView } from "@/features/crm/workspace-dashboard-view";

export function canExportDashboardSummary(ctx: WorkspaceContext) {
  return can(ctx, "dashboard.read") && can(ctx, "reports.read") && can(ctx, "reports.export");
}

type FileWindow = Metric["window"] | "last_six_months";
type Metric = { metric: string; count: number; window: "current_snapshot" | "selected_period" };

/** Count-only dashboard snapshot. Never serialize entire RPC output, labels, record IDs or financial values. */
export function dashboardSummaryRows(ctx: WorkspaceContext, input: unknown): Metric[] {
  if (!canExportDashboardSummary(ctx) || !input || typeof input !== "object") return [];
  const view = dashboardView(ctx);
  const data = input as Record<string, unknown>;
  const visible = (entity: string, ...fields: string[]) =>
    fields.every((field) => fieldAccess(ctx, entity, field) !== "hidden");
  const rows: Metric[] = [];
  function append(group: string, key: string, enabled: boolean, window: Metric["window"]) {
    const value = data[group];
    const count = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
    if (enabled && typeof count === "number" && Number.isSafeInteger(count) && count >= 0)
      rows.push({ metric: group + "." + key, count, window });
  }
  append("leads", "total", view.leads && visible("lead", "id", "archived_at"), "current_snapshot");
  append("leads", "new", view.leads && visible("lead", "id", "created_at"), "selected_period");
  append("leads", "qualified", view.leads && visible("lead", "id", "status_id", "archived_at"), "current_snapshot");
  append("leads", "converted_in_period", view.leads && visible("lead", "id", "converted_at"), "selected_period");
  append("deals", "active", view.dealActive && visible("deal", "id"), "current_snapshot");
  append("deals", "won", view.dealActive && visible("deal", "id", "won_at"), "selected_period");
  append("deals", "lost", view.dealLost && visible("deal", "id"), "selected_period");
  append(
    "quotations",
    "pending_approval",
    view.quotations && visible("quotation", "id", "internal_status"),
    "current_snapshot",
  );
  append(
    "quotations",
    "awaiting_customer",
    view.quotations && visible("quotation", "id", "customer_status"),
    "current_snapshot",
  );
  append(
    "quotations",
    "accepted_in_period",
    view.quotations && visible("quotation", "id", "customer_status", "responded_at"),
    "selected_period",
  );
  append(
    "activities",
    "upcoming",
    view.activities && visible("activity", "id", "owner_id", "status", "due_at"),
    "current_snapshot",
  );
  append(
    "activities",
    "overdue",
    view.activities && visible("activity", "id", "owner_id", "status", "due_at"),
    "current_snapshot",
  );
  return rows;
}

const countLabels: Record<string, string> = {
  "leads.total": "totalLeads",
  "leads.new": "newLeads",
  "leads.qualified": "qualifiedLeads",
  "leads.converted_in_period": "convertedLeads",
  "deals.active": "activeDeals",
  "deals.won": "wonDeals",
  "deals.lost": "lostDeals",
  "quotations.pending_approval": "pendingApproval",
  "quotations.awaiting_customer": "awaitingCustomer",
  "quotations.accepted_in_period": "acceptedQuotations",
  "activities.upcoming": "upcomingActivities",
  "activities.overdue": "overdueTasks",
};
export type DashboardFileRow = {
  section: string;
  label: string;
  count: number | null;
  value: number | null;
  window: string;
};

/** The Excel and PDF dashboard: counts, amounts and chart groups this person already sees on the page. No record names. */
export function dashboardFileRows(
  ctx: WorkspaceContext,
  input: unknown,
  text: { label: (key: string) => string; window: (key: FileWindow) => string },
): DashboardFileRow[] {
  if (!canExportDashboardSummary(ctx) || !input || typeof input !== "object") return [];
  const view = dashboardView(ctx);
  const data = input as Record<string, unknown>;
  const amount = (value: unknown) => {
    const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const summary = text.label("title");
  const rows: DashboardFileRow[] = dashboardSummaryRows(ctx, input).map(({ metric, count, window }) => ({
    section: summary,
    label: text.label(countLabels[metric]!),
    count,
    value: null,
    window: text.window(window),
  }));
  const deals = (data.deals ?? {}) as Record<string, unknown>;
  for (const [shown, key, label, window] of [
    [view.dealValue, "pipeline_value", "pipelineValue", "current_snapshot"],
    [view.dealWeighted, "weighted_value", "expectedRevenue", "current_snapshot"],
    [view.dealWon, "won_value", "wonValue", "selected_period"],
  ] as const) {
    const value = amount(deals[key]);
    if (shown && value !== null)
      rows.push({ section: summary, label: text.label(label), count: null, value, window: text.window(window) });
  }
  const groups = (key: string, name: string, shown: boolean, label: string, window: FileWindow, money: boolean) => {
    const list = data[key];
    if (!shown || !Array.isArray(list)) return;
    for (const item of list as Record<string, unknown>[])
      if (typeof item?.[name] === "string")
        rows.push({
          section: text.label(label),
          label: item[name],
          count: amount(item.count),
          value: money ? amount(item.value) : null,
          window: text.window(window),
        });
  };
  groups("pipeline_by_stage", "name", view.dealPipeline, "pipelineByStage", "current_snapshot", true);
  groups(
    "leads_by_status",
    "name",
    view.leads && fieldAccess(ctx, "lead", "status_id") !== "hidden",
    "leadsByStatus",
    "current_snapshot",
    false,
  );
  groups("lead_sources", "name", view.leads && leadSourceFieldsVisible(ctx), "leadSources", "selected_period", false);
  groups("won_trend", "month", view.dealWon, "wonTrend", "last_six_months", true);
  return rows;
}
