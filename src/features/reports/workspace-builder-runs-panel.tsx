import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { BuilderRunButton } from "./workspace-builder-run-button";

const history = z.array(z.object({ id: z.uuid(), ran_at: z.iso.datetime({ offset: true }) }).strict()).max(10);
export async function WorkspaceBuilderRunHistory({
  organization,
  definition,
  locale,
}: {
  organization: string;
  definition: string;
  locale: string;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const db = await createClient();
  const result = await db.rpc("workspace_builder_run_history", { p_org: organization, p_definition: definition });
  const parsed = history.safeParse(result.data);
  return (
    <Card className="mt-4">
      <CardHeader
        title={t("Private run history", "سجل التشغيل الخاص")}
        description={t(
          "Manual runs record a completion timestamp only; no manual report output, email, or sharing is stored.",
          "تسجّل العمليات اليدوية وقت الاكتمال فقط؛ لا يتم حفظ نتائج التقارير اليدوية أو إرسال بريد أو مشاركة البيانات.",
        )}
      />
      <CardBody className="space-y-3">
        {result.error || !parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {t("Run history is unavailable for this definition.", "سجل التشغيل غير متاح لهذا التعريف.")}
          </p>
        ) : (
          <>
            <BuilderRunButton definition={definition} locale={locale} />
            <p className="text-xs text-muted">
              {t(
                "Up to 10 successful manual runs are kept. Removing the saved definition also removes its history.",
                "يُحتفظ بآخر 10 عمليات تشغيل يدوية ناجحة. تؤدي إزالة التعريف المحفوظ إلى حذف سجله أيضًا.",
              )}
            </p>
            {!parsed.data.length ? (
              <p className="text-sm text-muted">{t("No recorded runs yet.", "لا توجد عمليات تشغيل مسجلة بعد.")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {parsed.data.map((row) => (
                  <li key={row.id} className="py-2 text-sm">
                    <time dateTime={row.ran_at}>{formatDateTime(row.ran_at, locale, "UTC")} UTC</time>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
