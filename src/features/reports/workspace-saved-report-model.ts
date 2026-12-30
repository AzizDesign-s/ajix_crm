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
  "customer_invoices",
] as const;
export const INVOICE_VALUE_COLUMNS = [
  "invoiced_value",
  "received_value",
  "outstanding_value",
  "overdue_value",
] as const;
/** The database returns columns in no useful order. Invoice figures read as a story: sent, received, due, late. */
export function orderInvoiceColumns(keys: string[]) {
  const order: string[] = ["label", "invoices", ...INVOICE_VALUE_COLUMNS];
  return keys.includes("invoiced_value") ? [...keys].sort((a, b) => order.indexOf(a) - order.indexOf(b)) : keys;
}

export const WORKSPACE_REPORT_RANGES = [7, 30, 90, 365] as const;

export function savedReportHref(report: string, days: number) {
  if (!WORKSPACE_REPORTS.some((value) => value === report) || !WORKSPACE_REPORT_RANGES.some((value) => value === days))
    return null;
  return `/app/reports?${new URLSearchParams({ report, range: String(days) })}`;
}
