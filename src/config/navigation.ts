import { can, hasModule, type WorkspaceContext } from "@/lib/permissions";
import { landingRoutes } from "@/features/profile/workspace-landing-model";

export type NavIcon =
  | "dashboard"
  | "leads"
  | "contacts"
  | "companies"
  | "deals"
  | "pipeline"
  | "products"
  | "quotations"
  | "invoices"
  | "activities"
  | "calendar"
  | "communication"
  | "reports"
  | "marketing"
  | "automation"
  | "team"
  | "roles"
  | "settings"
  | "support"
  | "organizations"
  | "subscriptions"
  | "packages"
  | "modules"
  | "billing"
  | "users"
  | "analytics"
  | "integrations"
  | "announcements"
  | "audit";

export type NavItem = {
  key: string;
  labelKey: string;
  href: string;
  icon: NavIcon;
  module?: string;
  permission?: string;
  hiddenWhenPermission?: string;
};

export type NavGroup = { key: string; labelKey: string; items: NavItem[] };

export const workspaceNav: NavGroup[] = [
  {
    key: "main",
    labelKey: "groupSales",
    items: [
      {
        key: "dashboard",
        labelKey: "dashboard",
        href: landingRoutes.dashboard.href,
        icon: "dashboard",
        module: "dashboard",
        permission: landingRoutes.dashboard.permission,
      },
      { key: "leads", labelKey: "leads", href: "/app/leads", icon: "leads", module: "leads", permission: "leads.read" },
      {
        key: "contacts",
        labelKey: "contacts",
        href: "/app/contacts",
        icon: "contacts",
        module: "contacts",
        permission: "contacts.read",
      },
      {
        key: "companies",
        labelKey: "companies",
        href: "/app/companies",
        icon: "companies",
        module: "companies",
        permission: "companies.read",
      },
      { key: "deals", labelKey: "deals", href: "/app/deals", icon: "deals", module: "deals", permission: "deals.read" },
      {
        key: "pipeline",
        labelKey: "pipeline",
        href: "/app/deals/board",
        icon: "pipeline",
        module: "pipelines",
        permission: "deals.read",
      },
      {
        key: "approvalInbox",
        labelKey: "approvalInbox",
        href: "/app/approvals",
        icon: "quotations",
        module: "quotations",
        permission: "quotations.read",
      },
      {
        key: "quotations",
        labelKey: "quotations",
        href: "/app/quotations",
        icon: "quotations",
        module: "quotations",
        permission: "quotations.read",
      },
      {
        key: "invoices",
        labelKey: "invoices",
        href: "/app/invoices",
        icon: "invoices",
        module: "quotations",
        permission: "quotations.read",
      },
      {
        key: "products",
        labelKey: "products",
        href: "/app/products",
        icon: "products",
        module: "products",
        permission: "products.read",
      },
    ],
  },
  {
    key: "engage",
    labelKey: "groupEngage",
    items: [
      {
        key: "myDay",
        labelKey: "myDay",
        href: "/app/my-day",
        icon: "calendar",
        module: "activities",
        permission: "activities.read",
      },
      {
        key: "activities",
        labelKey: "activities",
        href: "/app/activities",
        icon: "activities",
        module: "activities",
        permission: "activities.read",
      },
      {
        key: "calendar",
        labelKey: "calendar",
        href: "/app/calendar",
        icon: "calendar",
        module: "calendar",
        permission: "calendar.read",
      },
      {
        key: "communication",
        labelKey: "communication",
        href: "/app/communication",
        icon: "communication",
        module: "communication",
        permission: "communication.read",
      },
      {
        key: "marketing",
        labelKey: "marketing",
        href: "/app/marketing",
        icon: "marketing",
        module: "marketing",
        permission: "marketing.read",
      },
      {
        key: "automation",
        labelKey: "automation",
        href: "/app/automation",
        icon: "automation",
        module: "automation",
        permission: "automation.manage",
      },
    ],
  },
  {
    key: "insights",
    labelKey: "groupInsights",
    items: [
      {
        key: "reports",
        labelKey: "reports",
        href: "/app/reports",
        icon: "reports",
        module: "reports",
        permission: "reports.read",
      },
    ],
  },
  {
    key: "workspace",
    labelKey: "groupWorkspace",
    items: [
      {
        key: "setup",
        labelKey: "setupChecklist",
        href: "/app/setup",
        icon: "settings",
        module: "settings",
        permission: "settings.manage",
      },
      { key: "team", labelKey: "team", href: "/app/team", icon: "team", module: "team", permission: "team.read" },
      {
        key: "branches",
        labelKey: "branches",
        href: "/app/branches",
        icon: "organizations",
        module: "team",
        permission: "team.read",
      },
      { key: "roles", labelKey: "roles", href: "/app/roles", icon: "roles", module: "roles", permission: "roles.read" },
      {
        key: "settings",
        labelKey: "settings",
        href: "/app/settings",
        icon: "settings",
        module: "settings",
        permission: "settings.manage",
      },
      {
        key: "audit",
        labelKey: "audit",
        href: landingRoutes.audit.href,
        icon: "audit",
        module: "settings",
        permission: landingRoutes.audit.permission,
        hiddenWhenPermission: "settings.manage",
      },
      { key: "support", labelKey: "support", href: "/app/support", icon: "support", module: "settings" },
    ],
  },
];

/** The sidebar, favorites and command shortcuts all receive the same current authorized destinations. */
export function authorizedWorkspaceNavigation(
  ctx: Pick<WorkspaceContext, "modules" | "permissions" | "role" | "accessLevel">,
) {
  if (ctx.accessLevel === "none") return [];
  return workspaceNav
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.module || hasModule(ctx, item.module)) &&
          (!item.permission || can(ctx, item.permission)) &&
          (!item.hiddenWhenPermission || !can(ctx, item.hiddenWhenPermission)),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export const platformNav: NavGroup[] = [
  {
    key: "platform",
    labelKey: "groupPlatform",
    items: [
      { key: "dashboard", labelKey: "dashboard", href: "/admin", icon: "dashboard", permission: "dashboard.read" },
      {
        key: "organizations",
        labelKey: "organizations",
        href: "/admin/organizations",
        icon: "organizations",
        permission: "organizations.read",
      },
      {
        key: "analytics",
        labelKey: "analytics",
        href: "/admin/analytics",
        icon: "analytics",
        permission: "analytics.read",
      },
    ],
  },
  {
    key: "commercial",
    labelKey: "groupCommercial",
    items: [
      {
        key: "subscriptions",
        labelKey: "subscriptions",
        href: "/admin/subscriptions",
        icon: "subscriptions",
        permission: "subscriptions.read",
      },
      {
        key: "packages",
        labelKey: "packages",
        href: "/admin/packages",
        icon: "packages",
        permission: "packages.manage",
      },
      { key: "modules", labelKey: "modules", href: "/admin/modules", icon: "modules", permission: "modules.read" },
      { key: "billing", labelKey: "billing", href: "/admin/billing", icon: "billing", permission: "billing.read" },
    ],
  },
  {
    key: "operations",
    labelKey: "groupOperations",
    items: [
      { key: "support", labelKey: "supportDesk", href: "/admin/support", icon: "support", permission: "support.read" },
      {
        key: "integrations",
        labelKey: "integrations",
        href: "/admin/integrations",
        icon: "integrations",
        permission: "integrations.read",
      },
      {
        key: "announcements",
        labelKey: "announcements",
        href: "/admin/announcements",
        icon: "announcements",
        permission: "announcements.manage",
      },
      { key: "audit", labelKey: "audit", href: "/admin/audit", icon: "audit", permission: "audit.read" },
      { key: "help", labelKey: "helpCenter", href: "/admin/help", icon: "support" },
      {
        key: "settings",
        labelKey: "platformSettings",
        href: "/admin/settings",
        icon: "settings",
      },
    ],
  },
];
