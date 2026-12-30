import { OptimusTable } from "@/components/platform/optimus-table";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { operationsStructureCopy } from "./operations-structure-copy";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { automationPreviewRows } from "./automation-preview-model";

export async function AutomationPreviewHistory({ locale }: { locale: string }) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const ui = operationsStructureCopy(locale);
  const result = await (await createClient()).rpc("list_platform_automation_previews");
  const history = automationPreviewRows.safeParse(result.data);
  return (
    <Card>
      <CardHeader
        title={t("Count history", "سجل الأعداد")}
        description={t("The latest 50 counts made with Count now.", "أحدث ٥٠ عددًا تم حسابها بزر احسب الآن.")}
      />
      {result.error || !history.success ? (
        <ErrorState title={t("Could not load the count history", "تعذر تحميل سجل الأعداد")} />
      ) : (
        <OptimusTable
          id="automation-preview-history"
          columns={[
            { key: "draft", label: t("Saved check", "الفحص المحفوظ"), required: true },
            { key: "window", label: t("Days", "الأيام") },
            { key: "matches", label: t("Subscriptions", "الاشتراكات") },
            { key: "time", label: t("Counted at (UTC)", "وقت الحساب (UTC)") },
          ]}
          labels={{
            columns: ui.columns,
            reset: ui.reset,
            empty: t("No counts yet.", "لا توجد أعداد بعد."),
          }}
          rows={history.data.map((item) => ({
            key: item.id,
            cells: {
              draft: <bdi>{item.draft_name}</bdi>,
              window: formatNumber(item.deadline_days, locale),
              matches: formatNumber(item.matched_count, locale),
              time: <time dateTime={item.previewed_at}>{formatDateTime(item.previewed_at, locale, "UTC")}</time>,
            },
          }))}
        />
      )}
    </Card>
  );
}
