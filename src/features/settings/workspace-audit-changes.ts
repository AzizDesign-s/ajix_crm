import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";

/** Entities offered as a filter, with the values stored by the database triggers and functions. */
export const auditAreas = {
  leads: ["leads", "lead", "lead_reasons", "lead_score_rules"],
  contacts: ["contacts", "contact"],
  companies: ["companies", "company", "companys"],
  deals: ["deals", "deal", "deal_products"],
  quotations: ["quotations", "quotation", "quotation_templates", "sales_invoices"],
  products: ["products", "product", "product_categories", "price_list"],
  activities: ["activities", "activity", "activity_comment", "lite_task_comment", "notes"],
  people: [
    "organization_memberships",
    "organization_membership",
    "invitations",
    "restricted_license_invites",
    "teams",
    "departments",
    "workspace_branches",
    "workspace_access_reviews",
  ],
  roles: ["organization_roles", "role_permissions"],
  marketing: ["campaigns", "campaign", "meta_page_connections", "web_forms"],
  automation: ["automation_workflows", "automation_workflow", "workspace_builder_schedule"],
  imports: ["import_jobs"],
  support: ["support_tickets", "support_access_grants", "support_ticket_documents"],
  billing: [
    "invoice_transfer_references",
    "workspace_license_change_requests",
    "workspace_package_change_requests",
    "workspace_restricted_capacity_requests",
  ],
  targets: ["workspace_goals", "workspace_monthly_sales_targets", "workspace_fiscal_sales_targets"],
  files: ["attachments"],
  reports: ["report", "audit_log"],
  settings: [
    "organizations",
    "organization_settings",
    "workspace",
    "workspace_business_profile",
    "workspace_setup_steps",
    "modules",
    "integration_configurations",
    "workspace_record_layouts",
    "workspace_shared_presets",
    "workspace_shared_lead_views",
    "workspace_lead_table_defaults",
    "workspace_record_table_defaults",
    "workspace_directory_table_defaults",
    "workspace_organization_profile",
    "workspace_holidays",
    "pipelines",
    "pipeline_stages",
    "lead_statuses",
    "lead_sources",
    "custom_field_definitions",
    "email_templates",
    "tags",
  ],
} as const;
export type AuditArea = keyof typeof auditAreas;

export const auditEvents = {
  created: ["*.insert", "*.create", "*.created", "*.add", "*.added", "*_added"],
  updated: [
    "*.update",
    "*.updated",
    "*.edit",
    "*.rename",
    "*_changed",
    "*_updated",
    "*.configured",
    "*_saved",
    "*.saved",
  ],
  removed: ["*.delete", "*.remove", "*.removed", "*.archive", "*archived", "*_removed"],
  exported: ["data.exported", "*_export"],
} as const;
export type AuditEvent = keyof typeof auditEvents;

const reference = {
  owner_id: "members",
  default_owner_id: "members",
  leader_id: "members",
  created_by: "members",
  status_id: "lead_statuses",
  source_id: "lead_sources",
  pipeline_id: "pipelines",
  stage_id: "pipeline_stages",
  category_id: "product_categories",
  role_id: "organization_roles",
  team_id: "teams",
  department_id: "departments",
} as const;
export type AuditReferenceTable = Exclude<(typeof reference)[keyof typeof reference], "members">;

const singular: Record<string, string> = {
  leads: "lead",
  contacts: "contact",
  companies: "company",
  deals: "deal",
  quotations: "quotation",
  products: "product",
  activities: "activity",
};
// Values that describe work, never a person's contact details or free text.
const plainField =
  /^(status|priority|kind|type|score|probability|value|estimated_value|unit_price|tax_rate|annual_revenue|max_discount_percent|currency|industry|lifecycle_stage|preferred_channel|do_not_contact|license_key|visibility|scope|sort_order|field_type|trigger_event|quantity)$|^is_|_(at|on|date|count|percent|days|rows)$/;
const moneyField = /^(value|estimated_value|unit_price|annual_revenue|cost)$/;

export type AuditChange = { field: string; from: string | null; to: string | null; hidden: boolean };
type Entry = { from: unknown; to: unknown };

function pairs(changes: unknown): [string, Entry][] {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return [];
  return Object.entries(changes).filter(
    (pair): pair is [string, Entry] =>
      Boolean(pair[1]) && typeof pair[1] === "object" && "from" in pair[1] && "to" in pair[1],
  );
}

/** Referenced settings to look up so an ID can be shown by name. */
export function auditReferences(rows: readonly { changes: unknown }[]) {
  const wanted = new Map<AuditReferenceTable, Set<string>>();
  for (const row of rows)
    for (const [field, entry] of pairs(row.changes)) {
      const table = reference[field as keyof typeof reference];
      if (!table || table === "members") continue;
      for (const id of [entry.from, entry.to])
        if (typeof id === "string") wanted.set(table, (wanted.get(table) ?? new Set()).add(id));
    }
  return wanted;
}

/**
 * Before and after for one event. Contact details, free text, fields hidden from the reader's role, and
 * anything unrecognised are listed as changed without showing the value.
 */
export function auditChanges(
  ctx: Pick<WorkspaceContext, "fieldPermissions" | "role">,
  row: { entity_type: string | null; changes: unknown },
  names: ReadonlyMap<string, string>,
): AuditChange[] {
  const entity = singular[row.entity_type ?? ""] ?? row.entity_type ?? "";
  return pairs(row.changes).map(([field, entry]) => {
    const linked = field in reference;
    const values = [entry.from, entry.to];
    const readable =
      fieldAccess(ctx, entity, field) !== "hidden" &&
      (!moneyField.test(field) || fieldAccess(ctx, entity, "value") !== "hidden") &&
      values.every((v) => v === null || ["string", "number", "boolean"].includes(typeof v)) &&
      (linked ? values.every((v) => v === null || names.has(String(v))) : plainField.test(field)) &&
      values.every((v) => v !== "[redacted]");
    const show = (value: unknown) =>
      value === null || !readable ? null : linked ? names.get(String(value))! : String(value).slice(0, 120);
    return { field, from: show(entry.from), to: show(entry.to), hidden: !readable };
  });
}
