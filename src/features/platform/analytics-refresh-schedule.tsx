import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Figures } from "@/components/ui/figures";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { analyticsDateRangeResult } from "@/features/platform/analytics-date-range";
import { changeAnalyticsRefresh } from "@/features/platform/analytics-refresh-action";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/utils";

const scheduleState = z.object({
  frequency: z.enum(["daily", "weekly"]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  next_at: z.iso.datetime({ offset: true }).nullable(),
  expires_at: z.iso.datetime({ offset: true }).nullable(),
  last_at: z.iso.datetime({ offset: true }).nullable(),
  last_result: analyticsDateRangeResult.nullable(),
});

export async function AnalyticsRefreshSchedule({
  locale,
  outcome,
}: {
  locale: string;
  outcome: string | string[] | undefined;
}) {
  const label = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const title = label("Private recurring report", "تقرير دوري خاص");
  const mfa = (await getAccessSummary())?.aal === "aal2";
  const response = mfa ? await (await createClient()).rpc("read_platform_analytics_refresh") : null;
  const status = scheduleState.nullable().safeParse(response?.data ?? null);
  const available = mfa && response && !response.error && status.success;
  const current = available ? status.data : null;
  const formAction = changeAnalyticsRefresh.bind(null, locale);
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="space-y-4">
        <p className="text-sm text-muted">
          {label(
            "Runs automatically after the selected UTC boundary and keeps only your latest result. This permission expires after 30 days. No data is emailed.",
            "يُشغَّل آليًا بعد الموعد المحدد بتوقيت UTC ويحتفظ بنتيجتك الأخيرة فقط. تنتهي صلاحية التفويض بعد ٣٠ يومًا. لا تُرسل بيانات عبر البريد الإلكتروني.",
          )}
        </p>
        {!mfa ? (
          <Alert tone="warning">
            {label(
              "Verify two-factor authentication to manage this schedule.",
              "تحقق من المصادقة الثنائية لإدارة هذا الجدول.",
            )}
          </Alert>
        ) : !available ? (
          <Alert tone="warning">
            {label("Scheduling is not available in this environment.", "الجدولة غير متاحة في هذه البيئة.")}
          </Alert>
        ) : (
          <>
            {outcome === "failed" ? (
              <Alert tone="warning">
                {label(
                  "Could not save this schedule. Check the currency and try again.",
                  "تعذّر حفظ الجدول. تحقق من العملة وحاول مرة أخرى.",
                )}
              </Alert>
            ) : outcome === "saved" ? (
              <div role="status">
                <Alert tone="success">{label("Schedule updated.", "تم تحديث الجدول.")}</Alert>
              </div>
            ) : null}
            {current?.next_at ? (
              <p className="text-sm">
                {label("Next eligible run (UTC):", "التشغيل التالي (UTC):")}{" "}
                {formatDateTime(current.next_at, locale, "UTC")}
                {current.expires_at ? (
                  <>
                    {" "}
                    · {label("Expires (UTC):", "ينتهي (UTC):")} {formatDateTime(current.expires_at, locale, "UTC")}
                  </>
                ) : null}
              </p>
            ) : (
              <p className="text-sm">{label("No schedule is active.", "لا يوجد جدول نشط.")}</p>
            )}
            <form action={formAction} className="flex flex-wrap items-end gap-3">
              <FormField label={label("Frequency", "التكرار")} className="min-w-0 basis-52">
                <Select
                  name="frequency"
                  defaultValue={current?.frequency ?? "daily"}
                  options={[
                    { value: "daily", label: label("Daily", "يوميًا") },
                    { value: "weekly", label: label("Weekly on Monday", "أسبوعيًا يوم الاثنين") },
                  ]}
                />
              </FormField>
              <FormField label={label("Currency", "العملة")} className="basis-28" required>
                <Input name="currency" defaultValue={current?.currency ?? "AED"} maxLength={3} pattern="[A-Z]{3}" />
              </FormField>
              <button name="mode" value="enable" type="submit" className={buttonClass("primary")}>
                {label("Enable or renew schedule", "تفعيل الجدول أو تجديده")}
              </button>
              {current ? (
                <button name="mode" value="pause" formNoValidate type="submit" className={buttonClass("outline")}>
                  {label("Disable and clear result", "إيقاف الجدول ومسح النتيجة")}
                </button>
              ) : null}
            </form>
            {current?.last_result && current.last_at ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">
                  {label("Latest run (UTC):", "آخر تشغيل (UTC):")} {formatDateTime(current.last_at, locale, "UTC")}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["current", "prior"] as const).map((period) => {
                    const row = current.last_result![period];
                    return (
                      <section className="space-y-2" key={period}>
                        <h3 className="text-sm font-medium">
                          {period === "current"
                            ? label("Reporting window", "فترة التقرير")
                            : label("Previous window", "الفترة السابقة")}
                          <bdi className="block text-xs font-normal text-muted">
                            {row.from} / {row.through}
                          </bdi>
                        </h3>
                        <Figures
                          items={[
                            {
                              label: label("New organizations", "المؤسسات الجديدة"),
                              value: formatNumber(row.new_organizations, locale),
                            },
                            {
                              label: label("Invoiced", "المبالغ المفوترة"),
                              value: formatCurrency(row.invoiced, current.currency, locale),
                            },
                            {
                              label: label("Collected", "المبالغ المحصّلة"),
                              value: formatCurrency(row.collected, current.currency, locale),
                            },
                          ]}
                        />
                      </section>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
