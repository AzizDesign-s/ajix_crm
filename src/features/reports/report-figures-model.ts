import type { ReportRow } from "./workspace-report-comparison-model";

const NEVER = ["conversion_rate", "probability", "avg_days_in_stage", "win_rate", "avg_days_to_win", "members"];
/** One quotation can hold several products, and won and lost value are opposites: adding these would mislead. */
const NOT_HERE: Record<string, readonly string[]> = {
  product_performance: ["quoted", "accepted"],
  won_lost: ["value"],
};

/** Columns whose rows may be added into one honest total. */
export const addableColumns = (report: string, numeric: readonly string[]) =>
  numeric.filter((column) => !NEVER.includes(column) && !NOT_HERE[report]?.includes(column));

export const columnTotal = (rows: readonly ReportRow[], column: string) =>
  Math.round(rows.reduce((sum, row) => sum + Number(row[column] ?? 0), 0) * 1000) / 1000;

/** How the list beside a report is arranged. Every report belongs to one group. */
export const reportGroups = {
  leads: ["leads_by_status", "lead_sources", "conversion", "campaign_performance"],
  sales: [
    "pipeline",
    "won_lost",
    "sales_performance",
    "forecast",
    "quotations",
    "revenue_by_month",
    "customer_invoices",
  ],
  customers: ["customer_value", "companies_by_industry", "product_performance"],
  people: ["activities", "team_performance", "department_performance", "branch_performance", "employee_workload"],
} as const;
