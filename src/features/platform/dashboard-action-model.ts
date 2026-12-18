import { canPlatform } from "@/lib/permissions";

export function dashboardActions(
  access: Parameters<typeof canPlatform>[0],
  data: { renewals: readonly unknown[]; revenue: Record<string, number>; health: Record<string, number> },
) {
  const known = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);
  return [
    ...(canPlatform(access, "subscriptions.read")
      ? [
          {
            key: "renewals",
            value: known(data.renewals.length),
            destinations: [{ key: "subscriptionList", href: "/admin/subscriptions" }],
          },
        ]
      : []),
    ...(canPlatform(access, "billing.read")
      ? [
          {
            key: "overdue",
            value: known(data.revenue.overdue),
            destinations: [{ key: "invoiceStatus", href: "/admin/billing?status=overdue" }],
          },
        ]
      : []),
    ...(canPlatform(access, "support.read")
      ? [
          {
            key: "support",
            value: known(data.health.open_tickets),
            destinations: [
              { key: "open", href: "/admin/support?status=open" },
              { key: "inProgress", href: "/admin/support?status=in_progress" },
            ],
          },
        ]
      : []),
    ...(canPlatform(access, "integrations.read")
      ? [
          {
            key: "jobs",
            value: known(data.health.failed_jobs),
            destinations: [
              { key: "failed", href: "/admin/integrations?tab=jobs&status=failed" },
              { key: "dead", href: "/admin/integrations?tab=jobs&status=dead" },
            ],
          },
        ]
      : []),
  ];
}
