import { AnalyticsRefreshSchedule } from "@/features/platform/analytics-refresh-schedule";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { previewAnalyticsRefresh } from "@/features/platform/analytics-refresh-plan";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import type { SearchParams } from "@/lib/list-params";
import { formatDateTime } from "@/lib/utils";

export default async function AnalyticsSchedulePreview({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePlatform("analytics.read");
  const { locale } = await params;
  const sp = await searchParams;
  const ar = locale === "ar";
  const plan = previewAnalyticsRefresh({ frequency: sp.frequency ?? "daily", enabled: sp.preview === "1" });
  return (
    <>
      <PageHeader
        title={ar ? "معاينة جدول تحديث التقرير" : "Report refresh schedule preview"}
        description={
          ar
            ? "هذه المعاينة لا تحفظ جدولًا ولا تشغّل تقريرًا ولا ترسل أي بيانات."
            : "Manage a private recurring report or preview its date window."
        }
        actions={
          <Link href="/admin/analytics/range" className={buttonClass("outline")}>
            {ar ? "العودة إلى التقارير" : "Back to reports"}
          </Link>
        }
      />
      <AnalyticsRefreshSchedule locale={locale} outcome={sp.schedule} />
      <Card>
        <CardBody className="space-y-4">
          <p className="text-sm text-muted">
            {ar
              ? "يوميًا عند منتصف الليل، أو كل اثنين عند منتصف الليل بتوقيت UTC. تشمل النافذة الأيام المكتملة فقط. التقارير المحفوظة ذات التواريخ الثابتة لا تتغير."
              : "Daily at midnight or weekly on Monday at midnight UTC. The reporting window uses complete days only. Fixed-date saved reports are unchanged."}
          </p>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="preview" value="1" />
            <label className="grid gap-1 text-sm">
              {ar ? "التكرار" : "Frequency"}
              <select
                name="frequency"
                className="h-10 rounded-md border border-border bg-surface px-3"
                defaultValue={plan?.frequency ?? "daily"}
              >
                <option value="daily">{ar ? "يوميًا" : "Daily"}</option>
                <option value="weekly">{ar ? "أسبوعيًا" : "Weekly"}</option>
              </select>
            </label>
            <button type="submit" className={buttonClass("primary")}>
              {ar ? "حساب المعاينة" : "Calculate preview"}
            </button>
          </form>
          {!plan ? (
            <p role="alert" className="text-sm">
              {ar ? "التكرار غير صالح." : "Invalid frequency."}
            </p>
          ) : plan.enabled ? (
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt>{ar ? "وقت التحديث المحتمل (UTC)" : "Proposed refresh time (UTC)"}</dt>
                <dd>{formatDateTime(plan.next, locale, "UTC")}</dd>
              </div>
              <div>
                <dt>{ar ? "الفترة الشاملة" : "Inclusive window"}</dt>
                <dd>
                  <bdi>
                    {plan.from} / {plan.through}
                  </bdi>
                </dd>
              </div>
            </dl>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
