import { can, type WorkspaceContext } from "@/lib/permissions";

type Access = Pick<WorkspaceContext, "role" | "permissions" | "modules" | "accessLevel">;
export type WelcomeStep = "myDay" | "leads" | "deals" | "quotations" | "profile" | "help";

const paths = {
  myDay: "/app/my-day",
  leads: "/app/leads",
  deals: "/app/deals",
  quotations: "/app/quotations",
  profile: "/app/profile",
  help: "/app/help",
} as const;

/** Exact server page prerequisites; fixed hrefs cannot come from user/browser state. */
export function workspaceWelcomeSteps(ctx: Access): { key: WelcomeStep; href: (typeof paths)[WelcomeStep] }[] {
  if (ctx.accessLevel === "none") return [];
  const keys: WelcomeStep[] = [];
  if (can(ctx, "activities.read")) keys.push("myDay");
  const primary = can(ctx, "leads.read")
    ? "leads"
    : can(ctx, "deals.read")
      ? "deals"
      : can(ctx, "quotations.read")
        ? "quotations"
        : null;
  if (primary) keys.push(primary);
  keys.push("profile", "help");
  return keys.map((key) => ({ key, href: paths[key] }));
}
