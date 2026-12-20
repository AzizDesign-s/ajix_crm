import type { EntitlementPreview } from "./entitlement-preview-model";
export function EntitlementPreviewPanel({
  value,
  locale,
}: {
  value: EntitlementPreview | null | undefined;
  locale: string;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const yesNo = (value: boolean) => (value ? t("Yes", "نعم") : t("No", "لا"));
  return (
    <div className="mb-4 space-y-2 rounded-lg border border-border p-3 text-sm" aria-live="polite">
      <h3 className="font-semibold">{t("Entitlement preview", "معاينة الاستحقاق")}</h3>
      {value === undefined ? (
        <p>{t("Checking current settings.", "جارٍ التحقق من الإعدادات الحالية.")}</p>
      ) : value === null ? (
        <p>
          {t(
            "Preview unavailable with the current permissions or data.",
            "المعاينة غير متاحة بالأذونات أو البيانات الحالية.",
          )}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-1">
            <dt>{t("Eligible now", "مؤهلة الآن")}</dt>
            <dd>{yesNo(value.before)}</dd>
            <dt>{t("Eligible after change", "مؤهلة بعد التغيير")}</dt>
            <dd>{yesNo(value.after)}</dd>
            <dt>{t("Included by subscription", "مشمولة بالاشتراك")}</dt>
            <dd>{yesNo(value.included)}</dd>
            <dt>{t("Available on platform", "متاحة على المنصة")}</dt>
            <dd>{yesNo(value.available)}</dd>
            <dt>{t("Current activation setting", "إعداد التفعيل الحالي")}</dt>
            <dd>{value.activation === null ? t("Not configured", "غير مضبوط") : yesNo(value.activation)}</dd>
          </dl>
          {value.prerequisites_missing.length > 0 ? (
            <div>
              <p>{t("Direct prerequisites not enabled now:", "المتطلبات المباشرة غير المفعلة حالياً:")}</p>
              <ul className="list-inside list-disc">
                {value.prerequisites_missing.map((item) => (
                  <li key={item.name}>{locale === "ar" ? (item.name_ar ?? item.name) : item.name}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-muted">
            {t(
              "Eligibility only. This does not predict activation, user access or effects on other modules.",
              "هذه معاينة للأهلية فقط. لا تتنبأ بالتفعيل أو بوصول المستخدمين أو بتأثيرات على وحدات أخرى.",
            )}
          </p>
        </>
      )}
    </div>
  );
}
