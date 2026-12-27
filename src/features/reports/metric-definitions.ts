import { dashboardView } from "@/features/crm/workspace-dashboard-view";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { leadSourceFieldsVisible, reportFieldsAllowed } from "./field-visibility";
import { WORKSPACE_REPORTS } from "./workspace-saved-report-model";

type View = ReturnType<typeof dashboardView>;
type Rule = (view: View, ctx: WorkspaceContext) => boolean;
const lead = (view: View) => view.leads;
const open = (ctx: WorkspaceContext, entity: string, fields: string[]) =>
  fields.every((field) => fieldAccess(ctx, entity, field) !== "hidden");

/** Every number on the dashboard, the message holding its name, and who can see it there. */
const DASHBOARD = {
  leads: {
    totalLeads: ["dashboard.totalLeads", lead],
    newLeads: ["dashboard.newLeads", lead],
    qualifiedLeads: ["dashboard.qualifiedLeads", lead],
    unqualifiedLeads: [
      "dashboard.unqualifiedLeads",
      (view, ctx) => view.leads && open(ctx, "lead", ["id", "status_id", "archived_at"]),
    ],
    convertedLeads: [
      "dashboard.convertedLeads",
      (view, ctx) => view.leads && fieldAccess(ctx, "lead", "converted_at") !== "hidden",
    ],
    conversionRate: ["dashboard.conversionRate", lead],
    leadsByStatus: ["dashboard.leadsByStatus", lead],
    leadSources: ["dashboard.leadSources", (view, ctx) => view.leads && leadSourceFieldsVisible(ctx)],
  },
  deals: {
    activeDeals: ["dashboard.activeDeals", (view) => view.dealActive],
    pipelineValue: ["dashboard.pipelineValue", (view) => view.dealValue],
    expectedRevenue: ["dashboard.expectedRevenue", (view) => view.dealWeighted],
    wonValue: ["dashboard.wonValue", (view) => view.dealWon],
    wonDeals: ["dashboard.wonDeals", (view) => view.dealWon],
    lostDeals: ["dashboard.lostDeals", (view) => view.dealLost],
    averageDealSize: ["workspaceDashboardDealAverages.size", (view) => view.dealWon],
    averageCycle: [
      "workspaceDashboardDealAverages.cycle",
      (view, ctx) => view.dealActive && open(ctx, "deal", ["won_at", "created_at"]),
    ],
    pipelineByStage: ["dashboard.pipelineByStage", (view) => view.dealPipeline],
    wonTrend: ["dashboard.wonTrend", (view) => view.dealWon],
    leaderboard: ["dashboard.leaderboard", (view) => view.leaderboard],
    monthlyTarget: ["workspaceDashboardMonthlyTarget.title", (view) => view.monthlyTarget],
  },
  quotations: {
    pendingApproval: ["dashboard.pendingApproval", (view) => view.quotations],
    awaitingCustomer: ["dashboard.awaitingCustomer", (view) => view.quotations],
    acceptedQuotations: ["dashboard.acceptedQuotations", (view) => view.quoteAccepted],
  },
  activities: {
    upcomingActivities: ["dashboard.upcomingActivities", (view) => view.activities],
    overdueTasks: ["dashboard.overdueTasks", (view) => view.activities],
  },
} as const satisfies Record<string, Record<string, readonly [string, Rule]>>;

export type DashboardMetric = {
  [Group in keyof typeof DASHBOARD]: keyof (typeof DASHBOARD)[Group];
}[keyof typeof DASHBOARD];
export type MetricGroup = keyof typeof DASHBOARD | "reports";
/** "text" is the message key of the explanation, "label" the full path of the name shown on screen. */
export type MetricDefinition = { id: string; label: string; text: string };

export const dashboardMetricIds = Object.values(DASHBOARD).flatMap((group) => Object.keys(group)) as DashboardMetric[];

/** Definitions of only those numbers this person can open. */
export function visibleMetricDefinitions(ctx: WorkspaceContext): { group: MetricGroup; items: MetricDefinition[] }[] {
  const view = can(ctx, "dashboard.read") ? dashboardView(ctx) : null;
  const groups: { group: MetricGroup; items: MetricDefinition[] }[] = view
    ? Object.entries(DASHBOARD).map(([group, metrics]) => ({
        group: group as MetricGroup,
        items: Object.entries(metrics as Record<string, readonly [string, Rule]>).flatMap(([id, [label, allowed]]) =>
          allowed(view, ctx) ? [{ id, label, text: `dashboard.${id}` }] : [],
        ),
      }))
    : [];
  if (can(ctx, "reports.read"))
    groups.push({
      group: "reports",
      items: WORKSPACE_REPORTS.filter((report) => reportFieldsAllowed(ctx, report)).map((report) => ({
        id: `report-${report}`,
        label: `reports.${report}`,
        text: `reports.${report}`,
      })),
    });
  return groups.filter(({ items }) => items.length);
}
