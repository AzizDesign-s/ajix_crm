import { can, fieldAccess, scopeCovers, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { optionalPanelIds } from "@/features/dashboard/workspace-widget-layout";
import { canShowMonthlyTargetForecast } from "@/features/reports/monthly-target-forecast-model";
import { leadSourceFieldsVisible } from "@/features/reports/field-visibility";

export function dashboardView(ctx: WorkspaceContext) {
  const leads = can(ctx, "leads.read");
  const deals = can(ctx, "deals.read");
  const quotations = can(ctx, "quotations.read");
  const activities = can(ctx, "activities.read");
  const dealScope = scopeOf(ctx, "deals.read");
  const quoteRead = scopeOf(ctx, "quotations.read");
  const quoteApprove = can(ctx, "quotations.approve") ? scopeOf(ctx, "quotations.approve") : null;
  const scopes = [
    leads ? scopeOf(ctx, "leads.read") : null,
    deals ? dealScope : null,
    quotations ? (quoteRead && scopeCovers(quoteApprove, quoteRead) ? quoteApprove : quoteRead) : null,
  ].filter(Boolean);
  const scope =
    scopes.length > 0
      ? scopes.every((s) => s === scopes[0])
        ? (scopes[0] ?? "mixed")
        : "mixed"
      : activities
        ? "own"
        : "mixed";
  const dealField = (name: string) => fieldAccess(ctx, "deal", name) !== "hidden";
  const dealActive = deals && dealField("status");
  const dealValue = dealActive && dealField("value") && dealField("currency");
  const dealPipeline = dealValue && dealField("stage_id");
  const dealWon = dealValue && dealField("won_at");
  const dealLost = dealActive && dealField("lost_at");
  return {
    leads,
    deals,
    quotations,
    quoteAccepted:
      quotations &&
      ["id", "customer_status", "responded_at"].every((name) => fieldAccess(ctx, "quotation", name) !== "hidden"),
    activities,
    scope,
    dealActive,
    dealValue,
    dealPipeline,
    dealWon,
    dealLost,
    dealWeighted: dealPipeline && dealField("probability"),
    leaderboard:
      deals &&
      (dealScope === "team" || dealScope === "all") &&
      ["value", "currency", "owner_id", "status", "won_at"].every(
        (name) => fieldAccess(ctx, "deal", name) !== "hidden",
      ) &&
      fieldAccess(ctx, "profile", "full_name") !== "hidden" &&
      fieldAccess(ctx, "employee", "full_name") !== "hidden",
    reports: can(ctx, "reports.read"),
    subscriptionCapacity: can(ctx, "settings.manage"),
    approvals: quotations && can(ctx, "quotations.approve"),
    leadConversion:
      leads && ["created_at", "converted_at"].every((name) => fieldAccess(ctx, "lead", name) !== "hidden"),
    monthlyTarget: canShowMonthlyTargetForecast(ctx, "organization"),
    contacts:
      can(ctx, "contacts.read") &&
      fieldAccess(ctx, "contact", "id") !== "hidden" &&
      fieldAccess(ctx, "contact", "archived_at") !== "hidden",
    companies:
      can(ctx, "companies.read") &&
      fieldAccess(ctx, "company", "id") !== "hidden" &&
      fieldAccess(ctx, "company", "archived_at") !== "hidden",
  };
}

export function dashboardRecentVisible(view: ReturnType<typeof dashboardView>, type: string) {
  return type === "lead" ? view.leads : type === "deal" ? view.deals : type === "quotation" && view.quotations;
}

// Layout preferences never grant access: derive the same widget IDs from current role and field restrictions.
export const dashboardWidgetIds = [
  "lead-metrics",
  "deal-metrics",
  "quote-metrics",
  "activity-metrics",
  "pipeline",
  "agenda",
  "lead-status",
  "lead-sources",
  "leaderboard",
  "won-trend",
  "recent",
  "directory-metrics",
  "subscription-capacity",
  "monthly-target",
  "approvals",
  "notifications",
  "lead-conversion",
] as const;
export function permittedDashboardWidgetIds(ctx: WorkspaceContext): readonly (typeof dashboardWidgetIds)[number][] {
  if (!can(ctx, "dashboard.read")) return [];
  const view = dashboardView(ctx);
  const visible: Record<(typeof dashboardWidgetIds)[number], boolean> = {
    "lead-metrics": view.leads,
    "deal-metrics": view.dealActive,
    "quote-metrics": view.quotations,
    "activity-metrics": view.activities,
    pipeline: view.dealPipeline,
    agenda: view.activities,
    "lead-status": view.leads,
    "lead-sources": view.leads && leadSourceFieldsVisible(ctx),
    leaderboard: view.leaderboard,
    "won-trend": view.dealWon,
    recent: view.leads || view.deals || view.quotations,
    "directory-metrics": view.contacts || view.companies,
    "subscription-capacity": view.subscriptionCapacity,
    "monthly-target": view.monthlyTarget,
    approvals: view.approvals,
    notifications: true,
    "lead-conversion": view.leadConversion,
  };
  return dashboardWidgetIds.filter((id) => visible[id]);
}

/** Everything that may be placed on the dashboard, including the panels that wait in the library. */
export function permittedPanelIds(ctx: WorkspaceContext): readonly string[] {
  const standard = permittedDashboardWidgetIds(ctx);
  const people = standard.includes("leaderboard");
  const visible: Record<(typeof optionalPanelIds)[number], boolean> = {
    "employee-performance": people,
    "team-performance": people,
    "department-performance": people,
    "branch-performance": people && can(ctx, "team.read"),
    "campaign-performance":
      standard.includes("lead-metrics") &&
      can(ctx, "marketing.read") &&
      ["campaign_id", "created_at", "converted_at"].every((name) => fieldAccess(ctx, "lead", name) !== "hidden"),
  };
  return [...standard, ...optionalPanelIds.filter((id) => visible[id])];
}
