export type NavIcon =
  | "dashboard"
  | "leads"
  | "contacts"
  | "companies"
  | "deals"
  | "pipeline"
  | "products"
  | "quotations"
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
};

export type NavGroup = { key: string; labelKey: string; items: NavItem[] };

export const workspaceNav: NavGroup[] = [
  {
    key: "main",
    labelKey: "groupSales",
    items: [
      { key: "dashboard", labelKey: "dashboard", href: "/app", icon: "dashboard", module: "dashboard" },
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
        key: "quotations",
        labelKey: "quotations",
        href: "/app/quotations",
        icon: "quotations",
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
      { key: "team", labelKey: "team", href: "/app/team", icon: "team", module: "team", permission: "team.read" },
      { key: "roles", labelKey: "roles", href: "/app/roles", icon: "roles", module: "roles", permission: "roles.read" },
      {
        key: "settings",
        labelKey: "settings",
        href: "/app/settings",
        icon: "settings",
        module: "settings",
        permission: "settings.manage",
      },
      { key: "support", labelKey: "support", href: "/app/support", icon: "support", module: "settings" },
    ],
  },
];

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
      {
        key: "users",
        labelKey: "platformUsers",
        href: "/admin/users",
        icon: "users",
        permission: "platform_users.manage",
      },
      { key: "roles", labelKey: "platformRoles", href: "/admin/roles", icon: "roles" },
      { key: "audit", labelKey: "audit", href: "/admin/audit", icon: "audit", permission: "audit.read" },
      {
        key: "settings",
        labelKey: "platformSettings",
        href: "/admin/settings",
        icon: "settings",
        permission: "settings.manage",
      },
    ],
  },
];
