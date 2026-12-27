import { can, type WorkspaceContext } from "@/lib/permissions";

export const WORKSPACE_ENTRY = "/app/landing";
/** The allowlisted routes are in capability-based fallback order. No role names or IDs grant access. */
export const landingRoutes = {
  dashboard: { href: "/app", label: "dashboard", permission: "dashboard.read" },
  audit: { href: "/app/settings/audit", label: "audit", permission: "audit.read" },
  marketing: { href: "/app/marketing?tab=campaigns", label: "marketing", permission: "marketing.read" },
  my_day: { href: "/app/my-day", label: "myDay", permission: "activities.read" },
  my_tasks: { href: "/app/activities?view=tasks", label: "myTasks", permission: "activities.read" },
  quotations: { href: "/app/quotations", label: "quotations", permission: "quotations.read" },
  approvals: { href: "/app/approvals", label: "approvalInbox", permission: "quotations.read" },
  reports: { href: "/app/reports", label: "reports", permission: "reports.read" },
  leads: { href: "/app/leads", label: "leads", permission: "leads.read" },
  deals: { href: "/app/deals", label: "deals", permission: "deals.read" },
  contacts: { href: "/app/contacts", label: "contacts", permission: "contacts.read" },
  companies: { href: "/app/companies", label: "companies", permission: "companies.read" },
  products: { href: "/app/products", label: "products", permission: "products.read" },
  calendar: { href: "/app/calendar", label: "calendar", permission: "calendar.read" },
  communication: { href: "/app/communication", label: "communication", permission: "communication.read" },
  team: { href: "/app/team", label: "team", permission: "team.read" },
  roles: { href: "/app/roles", label: "roles", permission: "roles.read" },
  settings: { href: "/app/settings/general", label: "settings", permission: "settings.manage" },
  profile: { href: "/app/profile", label: "profile", permission: null },
} as const;

export type LandingKey = keyof typeof landingRoutes;
type LandingContext = Pick<WorkspaceContext, "modules" | "permissions" | "role" | "accessLevel">;

export function isLandingKey(value: unknown): value is LandingKey {
  return typeof value === "string" && Object.hasOwn(landingRoutes, value);
}

export function availableLandingKeys(ctx: LandingContext) {
  if (ctx.accessLevel === "none") return [];
  return (Object.keys(landingRoutes) as LandingKey[]).filter((key) => {
    const permission = landingRoutes[key].permission;
    return permission === null || can(ctx, permission);
  });
}

/** Valid Full workspaces always have their own profile, even with no business permissions. */
export function resolveLandingKey(value: unknown, ctx: LandingContext): LandingKey {
  const available = availableLandingKeys(ctx);
  return isLandingKey(value) && available.includes(value) ? value : (available[0] ?? "profile");
}
