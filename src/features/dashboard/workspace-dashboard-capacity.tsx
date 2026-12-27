import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { PanelTitle } from "./workspace-panel-parts";
import { buttonClass } from "@/components/ui/button";
import { DescriptionList } from "@/components/ui/page-header";
import { WorkspaceSeatSummary } from "@/features/platform/workspace-seat-summary";
import { WorkspaceRestrictedSeatSummary } from "@/features/platform/workspace-restricted-seat-summary";
import { WorkspaceStorageQuota } from "@/features/settings/workspace-storage-quota";
import { workspaceBillingCycle } from "@/features/settings/workspace-subscription-model";
import { Link } from "@/i18n/navigation";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { formatDate } from "@/lib/utils";

export async function WorkspaceDashboardCapacity({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  if (!can(ctx, "dashboard.read") || !can(ctx, "settings.manage")) return null;
  const [t, tc, ta, plan] = await Promise.all([
    getTranslations("settings"),
    getTranslations("common"),
    getTranslations("admin"),
    getTranslations("workspaceSubscriptionDetails"),
  ]);
  const sub = ctx.subscription;
  const cycle = workspaceBillingCycle(sub?.billing_cycle);
  const tz = ctx.organization.timezone;
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title={<PanelTitle>{t("subscription")}</PanelTitle>}
          actions={
            <Link href="/app/settings/subscription" className={buttonClass("outline", "sm")}>
              {t("subscription")}
            </Link>
          }
        />
        <CardBody>
          <DescriptionList
            items={[
              { label: t("planDetails"), value: sub?.package_name ?? plan("unavailable") },
              {
                label: tc("status"),
                value: sub ? (
                  <StatusBadge status={sub.status} label={ta(("subStatus." + sub.status) as "subStatus.active")} />
                ) : (
                  plan("unavailable")
                ),
              },
              { label: plan("cycle"), value: cycle ? plan(cycle) : plan("unavailable") },
              {
                label: t("renewal"),
                value: sub ? formatDate(sub.current_period_end, locale, tz) : plan("unavailable"),
              },
            ]}
          />
          <WorkspaceStorageQuota ctx={ctx} locale={locale} />
        </CardBody>
      </Card>
      <WorkspaceSeatSummary orgId={ctx.organization.id} locale={locale} scope="workspace" />
      {ctx.role.is_superuser && sub ? (
        <div className="lg:col-span-2">
          <WorkspaceRestrictedSeatSummary orgId={ctx.organization.id} locale={locale} timezone={tz} />
        </div>
      ) : null}
    </div>
  );
}
