import { AnalyticsRefreshSchedule } from "@/features/platform/analytics-refresh-schedule";
import { Figures } from "@/components/ui/figures";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { previewAnalyticsRefresh } from "@/features/platform/analytics-refresh-plan";
import { requirePlatform } from "@/lib/auth/platform";
import type { SearchParams } from "@/lib/list-params";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "معاينة جدول تحديث التقرير" : "Report refresh schedule preview" };
}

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
    <div className="space-y-6">
      <PageHeader
        title={ar ? "معاينة جدول تحديث التقرير" : "Report refresh schedule preview"}
        description={
          ar
            ? "هذه المعاينة لا تحفظ جدولًا ولا تشغّل تقريرًا ولا ترسل أي بيانات."
            : "Manage a private recurring report or preview its date window."
        }
        breadcrumbs={[
          { label: ar ? "التحليلات" : "Analytics", href: "/admin/analytics" },
          { label: ar ? "تقرير حسب الفترة" : "Custom date range report", href: "/admin/analytics/range" },
          { label: ar ? "الجدول" : "Schedule" },
        ]}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <AnalyticsRefreshSchedule locale={locale} outcome={sp.schedule} />
        <Card>
          <CardHeader title={ar ? "معاينة الفترة" : "Preview the date window"} />
          <CardBody className="space-y-4">
            <p className="text-sm text-muted">
              {ar
                ? "يوميًا عند منتصف الليل، أو كل اثنين عند منتصف الليل بتوقيت UTC. تشمل النافذة الأيام المكتملة فقط. التقارير المحفوظة ذات التواريخ الثابتة لا تتغير."
                : "Daily at midnight or weekly on Monday at midnight UTC. The reporting window uses complete days only. Fixed-date saved reports are unchanged."}
            </p>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="preview" value="1" />
              <FormField label={ar ? "التكرار" : "Frequency"} className="min-w-0 flex-1 basis-40">
                <Select
                  name="frequency"
                  defaultValue={plan?.frequency ?? "daily"}
                  options={[
                    { value: "daily", label: ar ? "يوميًا" : "Daily" },
                    { value: "weekly", label: ar ? "أسبوعيًا" : "Weekly" },
                  ]}
                />
              </FormField>
              <button type="submit" className={buttonClass("primary")}>
                {ar ? "حساب المعاينة" : "Calculate preview"}
              </button>
            </form>
            {!plan ? (
              <p role="alert" className="text-sm">
                {ar ? "التكرار غير صالح." : "Invalid frequency."}
              </p>
            ) : plan.enabled ? (
              <Figures
                items={[
                  {
                    label: ar ? "وقت التحديث المحتمل (UTC)" : "Proposed refresh time (UTC)",
                    value: formatDateTime(plan.next, locale, "UTC"),
                  },
                  {
                    label: ar ? "الفترة الشاملة" : "Inclusive window",
                    value: (
                      <bdi>
                        {plan.from} / {plan.through}
                      </bdi>
                    ),
                  },
                ]}
              />
            ) : null}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
