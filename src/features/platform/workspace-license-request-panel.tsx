import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/server";
import { requests } from "./workspace-license-request-model";
import { LicenseRequestControls } from "./workspace-license-request-controls";
export async function WorkspaceLicenseRequestPanel({
  scope,
  target,
  locale,
  canManage,
}: {
  scope: "workspace" | "platform";
  target: string;
  locale: string;
  canManage: boolean;
}) {
  const db = await createClient();
  const r =
    scope === "workspace"
      ? await db.rpc("organization_license_change_requests", { p_org: target })
      : await db.rpc("platform_subscription_license_change_requests", { p_subscription: target });
  const parsed = requests.safeParse(r.data);
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return (
    <Card>
      <CardHeader
        title={t("Full seat change requests", "طلبات تغيير مقاعد الترخيص الكامل")}
        description={t(
          "Manual review only. Requests do not change billing, seat limits, or member access.",
          "للمراجعة اليدوية فقط. لا تغير الطلبات الفوترة أو حدود المقاعد أو وصول الأعضاء.",
        )}
      />
      {r.error || !parsed.success ? (
        <ErrorState title={t("License requests unavailable", "طلبات الترخيص غير متاحة")} />
      ) : (
        <LicenseRequestControls
          scope={scope}
          target={target}
          locale={locale}
          canManage={canManage}
          rows={parsed.data}
        />
      )}
    </Card>
  );
}
