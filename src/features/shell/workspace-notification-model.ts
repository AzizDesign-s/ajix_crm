import { z } from "zod";
import { can, type WorkspaceContext } from "@/lib/permissions";

const recordPermissions = {
  leads: "leads.read",
  deals: "deals.read",
  quotations: "quotations.read",
  invoices: "quotations.read",
  activities: "activities.read",
  contacts: "contacts.read",
  companies: "companies.read",
} as const;
const staticLinks = {
  "/app/activities": "activities.read",
  "/app/leads": "leads.read",
  "/app/deals": "deals.read",
  "/app/team": "team.read",
  "/app/settings/support-access": "settings.manage",
  "/app/settings/subscription": "settings.manage",
  "/app/billing": "settings.manage",
  "/app/settings/integrations": "integrations.manage",
  "/app/approvals": "quotations.read",
} as const;
const ownAccountLinks = ["/app/security", "/app/help/updates"];
/** Report reminders open one report over one of the offered periods. */
const reportLink = /^\/app\/reports\?report=[a-z_]{3,40}&range=(?:7|30|90|365)$/;

export function notificationDestination(
  link: string | null,
  ctx: Pick<WorkspaceContext, "permissions" | "role" | "modules" | "accessLevel">,
) {
  if (!link) return null;
  if (ownAccountLinks.includes(link)) return { href: link } as const;
  if (link in staticLinks && can(ctx, staticLinks[link as keyof typeof staticLinks])) return { href: link } as const;
  if (reportLink.test(link)) return can(ctx, "reports.read") ? { href: link } : null;
  const ticket = /^\/app\/support\?ticket=([^&]+)$/.exec(link);
  if (ticket) return z.uuid().safeParse(ticket[1]).success ? { href: link } : null;
  const employee = /^\/app\/team\/([^/]+)$/.exec(link);
  if (employee) return z.uuid().safeParse(employee[1]).success && can(ctx, "team.manage") ? { href: link } : null;
  const match = /^\/app\/(leads|deals|quotations|invoices|activities|contacts|companies)\/([^/]+)$/.exec(link);
  if (!match || !z.uuid().safeParse(match[2]).success) return null;
  const table = match[1] as keyof typeof recordPermissions;
  if (!can(ctx, recordPermissions[table])) return null;
  return { href: link, table, id: match[2]! } as const;
}

const notificationCategoryRules = {
  activities: { exact: "activity.upcoming" },
  quotations: { prefix: "quotation." },
  tasks: { prefix: "task." },
  support: { prefix: "support." },
  subscription: { prefix: "subscription." },
  leads: { prefix: "lead." },
  automation: { prefix: "automation." },
  mentions: { prefix: "mention." },
  security: { prefix: "security." },
  reports: { prefix: "report." },
  assignments: { prefix: "assignment." },
  meetings: { prefix: "meeting." },
  deals: { prefix: "deal." },
  invitations: { prefix: "invitation." },
  usage: { prefix: "usage." },
  announcements: { prefix: "announcement." },
} as const;

type KnownCategory = keyof typeof notificationCategoryRules;
const categoryRules = Object.entries(notificationCategoryRules) as [
  KnownCategory,
  (typeof notificationCategoryRules)[KnownCategory],
][];
export const workspaceInboxCategories = ["all", ...categoryRules.map(([name]) => name), "other"] as const;
export type WorkspaceInboxCategory = (typeof workspaceInboxCategories)[number];

export function workspaceInboxCategory(raw: unknown): WorkspaceInboxCategory {
  return workspaceInboxCategories.find((category) => category === raw) ?? "all";
}

export function workspaceNotificationCategory(type: string): KnownCategory | "other" {
  return (
    categoryRules.find(([, rule]) => ("exact" in rule ? type === rule.exact : type.startsWith(rule.prefix)))?.[0] ??
    "other"
  );
}

export function workspaceInboxCategoryFilters(category: WorkspaceInboxCategory) {
  const filter = ([, rule]: (typeof categoryRules)[number]) =>
    "exact" in rule
      ? ({ operator: "eq", pattern: rule.exact } as const)
      : ({ operator: "like", pattern: rule.prefix + "%" } as const);
  if (category === "all") return [];
  if (category === "other") return categoryRules.map((entry) => ({ ...filter(entry), exclude: true }));
  const entry = categoryRules.find(([name]) => name === category);
  return entry ? [{ ...filter(entry), exclude: false }] : [];
}
