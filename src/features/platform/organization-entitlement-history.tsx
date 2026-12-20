import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { entitlementHistory } from "./organization-entitlement-history-model";

export async function OrganizationEntitlementHistory({ orgId, locale }: { orgId: string; locale: string }) {
  const db = await createClient();
  const { data, error } = await db.rpc("platform_module_entitlement_history", { p_org: orgId });
  const history = entitlementHistory.safeParse(data);
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const actions = {
    activated: t("Activated", "تم التفعيل"),
    deactivated: t("Deactivated", "تم إلغاء التفعيل"),
    entitlement_granted: t("Access override granted", "تم منح تجاوز الوصول"),
    entitlement_revoked: t("Access override revoked", "تم سحب تجاوز الوصول"),
    entitlement_cleared: t("Access override removed", "تمت إزالة تجاوز الوصول"),
  };
  return (
    <Card>
      <CardHeader
        title={t("Module change history", "سجل تغييرات الوحدات")}
        description={t(
          "Latest 25 recorded changes for this workspace. A historical change does not describe current access.",
          "آخر 25 تغييراً مسجلاً لمساحة العمل هذه. لا يعبّر السجل عن الوصول الحالي.",
        )}
      />
      {error || !history.success ? (
        <ErrorState title={t("Could not load module history", "تعذر تحميل سجل الوحدات")} />
      ) : history.data.length === 0 ? (
        <EmptyState title={t("No module changes recorded", "لا توجد تغييرات مسجلة على الوحدات")} />
      ) : (
        <ul className="divide-y divide-border">
          {history.data.map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm">
              <div>
                <bdi className="font-medium">{locale === "ar" ? (row.name_ar ?? row.name) : row.name}</bdi>
                <p className="text-muted">{actions[row.action]}</p>
              </div>
              <time className="text-muted" dateTime={row.created_at}>
                {formatDateTime(row.created_at, locale)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
