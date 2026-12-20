import { z } from "zod";
export const dashboardSections = ["charts", "period", "actions", "details"] as const;
export type DashboardSectionId = (typeof dashboardSections)[number];

export function hiddenDashboardSections(raw: string): DashboardSectionId[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? dashboardSections.filter((section) => value.includes(section)) : [];
  } catch {
    return [];
  }
}

export const dashboardSyncState = z.object({
  revision: z.number().int().min(0).max(2147483646),
  hidden: z
    .array(z.enum(dashboardSections))
    .max(4)
    .refine((items) => new Set(items).size === items.length),
});
export const dashboardSyncInput = dashboardSyncState.strict();

export function preferredDashboardLayout(browser: string | null, synced: DashboardSectionId[] | undefined) {
  return browser === null ? (synced ?? []) : hiddenDashboardSections(browser);
}
