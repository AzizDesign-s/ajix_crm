import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { createClient } from "@/lib/supabase/server";
import { referenceTerms } from "./reference-license-terms-model";
import { ReferenceLicenseTermsEditor } from "./reference-license-terms-editor";
export async function ReferenceLicenseTermsPanel({ versionId, locale }: { versionId: string; locale: string }) {
  const db = await createClient();
  const response = await db.rpc("package_version_license_terms_read", { p_version: versionId });
  const model = referenceTerms.safeParse(response.data);
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return (
    <Card>
      <CardHeader
        title={
          t("Reference-only license terms", "شروط الترخيص المرجعية فقط") +
          (model.success ? " · v" + model.data.version : "")
        }
        description={t(
          "Planning only. These fields do not change active prices or seat limits and do not enable Lite or Billing.",
          "للتخطيط فقط. لا تغيّر هذه الحقول الأسعار النشطة أو حدود المقاعد ولا تفعّل الترخيص الخفيف أو ترخيص الفوترة.",
        )}
      />
      {response.error || !model.success ? (
        <ErrorState title={t("Reference terms unavailable", "الشروط المرجعية غير متاحة")} />
      ) : (
        <ReferenceLicenseTermsEditor versionId={versionId} locale={locale} model={model.data} />
      )}
    </Card>
  );
}
