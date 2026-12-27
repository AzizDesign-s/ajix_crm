import { can, type WorkspaceContext } from "@/lib/permissions";
import { WORKSPACE_ENTRY } from "@/features/profile/workspace-landing-model";

const guides = [
  { id: "gettingStarted", href: WORKSPACE_ENTRY, permission: null },
  { id: "leads", href: "/app/leads", permission: "leads.read" },
  { id: "deals", href: "/app/deals/board", permission: "deals.read", module: "pipelines" },
  { id: "quotations", href: "/app/quotations", permission: "quotations.read" },
  { id: "contacts", href: "/app/contacts", permission: "contacts.read" },
  { id: "companies", href: "/app/companies", permission: "companies.read" },
  { id: "products", href: "/app/products", permission: "products.read" },
  { id: "calendar", href: "/app/calendar", permission: "calendar.read" },
  { id: "marketing", href: "/app/marketing", permission: "marketing.read" },
  { id: "automation", href: "/app/automation", permission: "automation.manage" },
  { id: "roles", href: "/app/roles", permission: "roles.read" },
  { id: "activities", href: "/app/my-day", permission: "activities.read" },
  { id: "reports", href: "/app/reports", permission: "reports.read" },
  { id: "employees", href: "/app/team", permission: "team.read" },
  { id: "subscription", href: "/app/settings/subscription", permission: "settings.manage" },
  { id: "profile", href: "/app/profile", permission: null },
  { id: "support", href: "/app/support", permission: null },
] as const;

export function workspaceHelpGuides(ctx: WorkspaceContext) {
  if (ctx.accessLevel === "none") return [];
  return guides.filter(
    (guide) =>
      (!guide.permission || can(ctx, guide.permission)) && (!("module" in guide) || ctx.modules.includes(guide.module)),
  );
}
