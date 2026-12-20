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
        title={t("Manual preview history", "سجل المعاينات اليدوية")}
        description={t(
          "Latest 50 saved previews. Counts do not represent jobs or notifications.",
          "أحدث ٥٠ معاينة محفوظة. لا تمثل الأعداد مهام أو إشعارات.",
        )}
      />
      {result.error || !history.success ? (
        <ErrorState title={t("Could not load preview history", "تعذر تحميل سجل المعاينات")} />
      ) : (
        <OptimusTable
          id="automation-preview-history"
          columns={[
            { key: "draft", label: t("Draft", "المسودة"), required: true },
            { key: "window", label: t("Window (days)", "المدة (بالأيام)") },
            { key: "matches", label: t("Matches", "النتائج المطابقة") },
            { key: "time", label: t("Preview time (UTC)", "وقت المعاينة (UTC)") },
          ]}
          labels={{
            columns: ui.columns,
            reset: ui.reset,
            empty: t("No manual previews yet.", "لا توجد معاينات يدوية بعد."),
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
