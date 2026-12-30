import { quotationPricingVisible } from "@/features/quotations/pdf-model";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
type FieldContext = Pick<WorkspaceContext, "fieldPermissions" | "role"> &
  Partial<Pick<WorkspaceContext, "permissions" | "modules" | "accessLevel">>;

const WON = ["deal.value", "deal.currency", "deal.status", "deal.won_at"];
const UNIT = [...WON, "deal.owner_id", "lead.owner_id", "lead.converted_at"];
/** The database applies the same rules in private.workspace_added_report_allowed. */
const ADDED_REPORTS: Record<string, { fields: string[]; owner: string; permission?: string }> = {
  revenue_by_month: { fields: WON, owner: "deal" },
  customer_value: { fields: [...WON, "deal.company_id", "company.name"], owner: "deal", permission: "companies.read" },
  companies_by_industry: { fields: ["company.industry"], owner: "company", permission: "companies.read" },
  product_performance: { fields: ["quotation.total", "quotation.currency", "product.name"], owner: "quotation" },
  customer_invoices: {
    fields: ["quotation.total", "quotation.currency"],
    owner: "quotation",
    permission: "quotations.read",
  },
  campaign_performance: { fields: ["lead.campaign_id", "lead.converted_at"], owner: "lead" },
  department_performance: { fields: UNIT, owner: "deal" },
  branch_performance: { fields: UNIT, owner: "deal", permission: "team.read" },
  employee_workload: {
    fields: ["deal.owner_id", "deal.status", "lead.owner_id", "lead.converted_at"],
    owner: "deal",
  },
};

export function reportUsesPipelineFilter(report: string) {
  return (
    ["pipeline", "won_lost", "sales_performance", "forecast", "employee_workload"].includes(report) ||
    ["revenue_by_month", "customer_value", "department_performance", "branch_performance"].includes(report)
  );
}

export function leadSourceFieldsVisible(ctx: FieldContext) {
  return ["source_id", "source", "source_key", "source_name"].every(
    (field) => fieldAccess(ctx, "lead", field) !== "hidden",
  );
}

/** These are the only existing reports in which crm_report applies source_id. */
export function reportUsesLeadSourceFilter(report: string) {
  return report === "leads_by_status" || report === "conversion";
}

export function reportFieldsAllowed(ctx: FieldContext, report: string, ownerFilter = false, sourceFilter = false) {
  if (
    (report === "lead_sources" || (sourceFilter && reportUsesLeadSourceFilter(report))) &&
    !leadSourceFieldsVisible(ctx)
  )
    return false;
  const visible = (entity: string, field: string) => fieldAccess(ctx, entity, field) !== "hidden";
  const added = Object.hasOwn(ADDED_REPORTS, report) ? ADDED_REPORTS[report] : undefined;
  if (added) {
    const { permissions, modules, accessLevel } = ctx;
    if (
      added.permission &&
      permissions &&
      modules &&
      accessLevel &&
      !can({ permissions, modules, accessLevel, role: ctx.role }, added.permission)
    )
      return false;
    if ((report === "product_performance" || report === "customer_invoices") && !quotationPricingVisible(ctx))
      return false;
    if (ownerFilter && !visible(added.owner, "owner_id")) return false;
    return added.fields.every((name) => {
      const [entity, field] = name.split(".") as [string, string];
      return visible(entity, field);
    });
  }
  if (report === "forecast" && ["currency", "expected_close_date", "status"].some((field) => !visible("deal", field)))
    return false;
  if (report === "won_lost" && !visible("deal", "lost_reason")) return false;
  if (
    ["pipeline", "won_lost", "sales_performance", "forecast", "team_performance"].includes(report) &&
    !visible("deal", "value")
  )
    return false;
  if (["pipeline", "forecast"].includes(report) && !visible("deal", "probability")) return false;
  if (
    (["sales_performance", "team_performance"].includes(report) ||
      (ownerFilter && ["pipeline", "won_lost", "forecast"].includes(report))) &&
    !visible("deal", "owner_id")
  )
    return false;
  if (
    (report === "team_performance" ||
      (ownerFilter && ["leads_by_status", "lead_sources", "conversion"].includes(report))) &&
    !visible("lead", "owner_id")
  )
    return false;
  if (report === "quotations" && (!quotationPricingVisible(ctx) || (ownerFilter && !visible("quotation", "owner_id"))))
    return false;
  return true;
}
