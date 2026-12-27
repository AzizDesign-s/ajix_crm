import { z } from "zod";
export type NavigationBadge = { count: number; more: boolean; label: "badgeDue" | "badgePending" | "badgePendingMore" };
export type NavigationBadges = { myDay?: NavigationBadge; approvalInbox?: NavigationBadge };
export function dueActivityBadge(count: unknown): NavigationBadge | undefined {
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count <= 0) return undefined;
  return { count, more: false, label: "badgeDue" };
}
const approvalPage = z.object({ more: z.boolean(), rows: z.array(z.object({ id: z.uuid() })).max(100) });
export function pendingApprovalBadge(value: unknown): NavigationBadge | undefined {
  const parsed = approvalPage.safeParse(value);
  if (!parsed.success || !parsed.data.rows.length) return undefined;
  const count = parsed.data.rows.length;
  if (new Set(parsed.data.rows.map((row) => row.id)).size !== count) return undefined;
  return { count, more: parsed.data.more, label: parsed.data.more ? "badgePendingMore" : "badgePending" };
}
export function navigationBadgeText(badge: NavigationBadge, locale: string) {
  return new Intl.NumberFormat(locale).format(Math.min(badge.count, 99)) + (badge.count > 99 || badge.more ? "+" : "");
}
