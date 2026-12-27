import { savedReportHref } from "@/features/reports/workspace-saved-report-model";

type Access = {
  leads: boolean;
  deals: boolean;
  activities: boolean;
  reports: boolean;
};
const reportByWidget = {
  leadStatus: "leads_by_status",
  leadSources: "lead_sources",
  pipeline: "pipeline",
  wonTrend: "won_lost",
  leaderboard: "team_performance",
  departments: "department_performance",
  branches: "branch_performance",
  campaigns: "campaign_performance",
} as const;
type ReportWidget = keyof typeof reportByWidget;
type Widget = ReportWidget | "activeDeals" | "myDay" | "myOverdue";

export function dashboardWidgetHref(
  widget: Widget,
  access: Access,
  range: number,
  reportAllowed: (report: string) => boolean,
): string | null {
  switch (widget) {
    case "activeDeals":
      return access.deals ? "/app/deals?status=open" : null;
    case "myDay":
      return access.activities ? "/app/my-day" : null;
    case "myOverdue":
      return access.activities ? "/app/activities?who=mine&due=overdue" : null;
  }
  if (!access.reports) return null;
  const report = reportByWidget[widget];
  if (!report) return null;
  if ((widget === "leadStatus" || widget === "leadSources" || widget === "campaigns") && !access.leads) return null;
  if ((widget === "departments" || widget === "branches") && !(access.leads && access.deals)) return null;
  if ((widget === "pipeline" || widget === "wonTrend" || widget === "leaderboard") && !access.deals) return null;
  if (widget === "leaderboard" && !access.leads) return null;
  return reportAllowed(report) ? savedReportHref(report, range) : null;
}
