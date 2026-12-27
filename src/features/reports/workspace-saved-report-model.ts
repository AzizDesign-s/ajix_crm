export const WORKSPACE_REPORTS = [
  "leads_by_status",
  "lead_sources",
  "conversion",
  "pipeline",
  "won_lost",
  "sales_performance",
  "forecast",
  "quotations",
  "activities",
  "team_performance",
  "revenue_by_month",
  "customer_value",
  "companies_by_industry",
  "product_performance",
  "campaign_performance",
  "department_performance",
  "branch_performance",
  "employee_workload",
] as const;
export const WORKSPACE_REPORT_RANGES = [7, 30, 90, 365] as const;

export function savedReportHref(report: string, days: number) {
  if (!WORKSPACE_REPORTS.some((value) => value === report) || !WORKSPACE_REPORT_RANGES.some((value) => value === days))
    return null;
  return `/app/reports?${new URLSearchParams({ report, range: String(days) })}`;
}
