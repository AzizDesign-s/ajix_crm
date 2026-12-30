import { can, canWrite, hasModule, type WorkspaceContext } from "@/lib/permissions";

type Context = Pick<WorkspaceContext, "modules" | "permissions" | "role" | "accessLevel">;
type Rule = { area: string; key: string; href: string; write?: string; read?: string; module?: string };

/** What a person can usefully do from each area. Every link is an existing page with its own checks. */
const rules = [
  { area: "/app/leads", key: "newLead", href: "/app/leads/new", write: "leads.create" },
  { area: "/app/leads", key: "importLeads", href: "/app/leads/import", write: "leads.import" },
  { area: "/app/leads", key: "leadBoard", href: "/app/leads/board", read: "leads.read" },
  { area: "/app/leads", key: "duplicateLeads", href: "/app/leads/duplicates", read: "leads.read" },
  { area: "/app/contacts", key: "newContact", href: "/app/contacts/new", write: "contacts.create" },
  { area: "/app/contacts", key: "importContacts", href: "/app/contacts/import", write: "contacts.import" },
  { area: "/app/companies", key: "newCompany", href: "/app/companies/new", write: "companies.create" },
  { area: "/app/companies", key: "importCompanies", href: "/app/companies/import", write: "companies.import" },
  { area: "/app/deals", key: "newDeal", href: "/app/deals/new", write: "deals.create" },
  { area: "/app/deals", key: "importDeals", href: "/app/deals/import", write: "deals.import" },
  { area: "/app/deals", key: "dealBoard", href: "/app/deals/board", read: "deals.read", module: "pipelines" },
  { area: "/app/deals", key: "pipelineSettings", href: "/app/settings/pipelines", read: "pipelines.manage" },
  { area: "/app/products", key: "newProduct", href: "/app/products/new", write: "products.create" },
  { area: "/app/products", key: "importProducts", href: "/app/products/import", write: "products.import" },
  { area: "/app/products", key: "priceLists", href: "/app/products/price-lists", read: "products.read" },
  { area: "/app/quotations", key: "newQuotation", href: "/app/quotations/new", write: "quotations.create" },
  { area: "/app/quotations", key: "approvals", href: "/app/approvals", read: "quotations.read" },
  {
    area: "/app/quotations",
    key: "quotationSettings",
    href: "/app/settings/general?part=quotations",
    read: "settings.manage",
  },
  { area: "/app/invoices", key: "newInvoice", href: "/app/invoices/new", write: "quotations.create" },
  { area: "/app/invoices", key: "quotations", href: "/app/quotations", read: "quotations.read" },
  { area: "/app/approvals", key: "quotations", href: "/app/quotations", read: "quotations.read" },
  { area: "/app/activities", key: "newTask", href: "/app/activities?new=1&type=task", write: "activities.create" },
  { area: "/app/activities", key: "calendar", href: "/app/calendar", read: "calendar.read" },
  { area: "/app/calendar", key: "newMeeting", href: "/app/activities?new=1&type=meeting", write: "activities.create" },
  { area: "/app/calendar", key: "activities", href: "/app/activities", read: "activities.read" },
  { area: "/app/my-day", key: "newTask", href: "/app/activities?new=1&type=task", write: "activities.create" },
  { area: "/app/marketing", key: "integrations", href: "/app/settings/integrations", read: "integrations.manage" },
  { area: "/app/team", key: "roles", href: "/app/roles", read: "roles.read" },
  { area: "/app/team", key: "hierarchy", href: "/app/team/hierarchy", read: "team.read" },
  { area: "/app/roles", key: "team", href: "/app/team", read: "team.read" },
  { area: "/app/settings", key: "security", href: "/app/security" },
  { area: "/app/security", key: "auditLog", href: "/app/settings/audit", read: "audit.read" },
] as const satisfies readonly Rule[];

export type PageActionKey = (typeof rules)[number]["key"];
export type PageAction = { area: string; href: string; label: string };

export function workspacePageActions(ctx: Context) {
  if (ctx.accessLevel === "none") return [];
  return (rules as readonly Rule[])
    .filter(
      (rule) =>
        (!rule.write || canWrite(ctx, rule.write)) &&
        (!rule.read || can(ctx, rule.read)) &&
        (!rule.module || hasModule(ctx, rule.module)),
    )
    .map((rule) => ({ area: rule.area, key: rule.key as PageActionKey, href: rule.href }));
}

/** Actions for the area being viewed, without a link to the page already open. */
export function pageActionsFor(actions: readonly PageAction[], pathname: string) {
  return actions.filter(
    ({ area, href }) => (pathname === area || pathname.startsWith(area + "/")) && href !== pathname,
  );
}
