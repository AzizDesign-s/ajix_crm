import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { workspaceOfferComparison } from "./workspace-package-offer-model";
import { viewSchema } from "./package-change-model";
import { PackageChangeControls } from "./package-change-controls";

export async function PackageChangePanel({
  organization,
  subscription,
  locale,
  canManage,
}: {
  organization: string;
  subscription?: string;
  locale: string;
  canManage: boolean;
}) {
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const title = t("Package change inquiries", "استفسارات تغيير الباقة");
  const access = await getAccessSummary();
  if (access?.aal !== "aal2")
    return (
      <Card>
        <CardHeader
          title={title}
          description={t(
            "Complete two-factor verification to view package inquiries.",
            "أكمل التحقق الثنائي لعرض استفسارات الباقات.",
          )}
          actions={
            <TwoFactorLink
              next={
                subscription ? "/admin/subscriptions/" + subscription + "?view=requests" : "/app/settings/subscription"
              }
            />
          }
        />
      </Card>
    );
  const db = await createClient();
  const result = await db.rpc("read_workspace_package_change", {
    p_org: organization,
    ...(subscription ? { p_subscription: subscription } : {}),
  });
  if (result.error?.code === "42501") return null;
  const rows = viewSchema.safeParse(result.data);
  const comparison =
    !subscription && rows.success && !result.error
      ? await db.rpc("workspace_package_offer_comparison", { p_org: organization })
      : null;
  const parsedComparison = workspaceOfferComparison.safeParse(comparison?.error ? null : comparison?.data);
  return (
    <Card>
      <CardHeader
        title={title}
        description={t(
          "Request a review, not a plan change. Your current agreement, scheduled changes and billing stay unchanged. Any new terms require a separate quote.",
          "اطلب مراجعة لا تغييرًا للباقة. يظل اتفاقك الحالي والتغييرات المجدولة والفوترة دون تغيير. تتطلب أي شروط جديدة عرض سعر منفصلاً.",
        )}
      />
      {result.error || !rows.success ? (
        <ErrorState title={t("Package inquiries are unavailable.", "استفسارات الباقات غير متاحة.")} />
      ) : (
        <PackageChangeControls
          organization={organization}
          locale={locale}
          platform={Boolean(subscription)}
          canManage={canManage}
          data={rows.data}
          comparison={parsedComparison.success ? parsedComparison.data : null}
        />
      )}
    </Card>
  );
}
