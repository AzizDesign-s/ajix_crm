import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { automationDraftRows } from "./automation-draft-model";
import { changeAutomationSchedule } from "./automation-schedule-action";

const scheduleShape = z.object({
  draft_id: z.uuid().nullable(),
  name: z.string().nullable(),
  last_run: z.object({ at: z.iso.datetime({ offset: true }), matches: z.number().int().nonnegative() }).nullable(),
});

export async function AutomationSchedulePanel({ locale, result }: { locale: string; result: unknown }) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const db = await createClient();
  const [status, rules] = await Promise.all([
    db.rpc("platform_automation_schedule_status"),
    db.rpc("list_platform_automation_drafts"),
  ]);
  const schedule = scheduleShape.safeParse(status.data);
  const drafts = automationDraftRows.safeParse(rules.data);
  return (
    <Card>
      <CardHeader
        title={t("Internal deadline evaluation", "التقييم الداخلي للمواعيد")}
        description={t(
          "Off by default. Once enabled, the maintenance worker can record one match count per rule per UTC day. No email, notifications or subscription changes.",
          "متوقف افتراضياً. عند التفعيل، يمكن لعامل الصيانة تسجيل عدد مطابقات واحد لكل قاعدة في اليوم بتوقيت UTC. لا تُرسل رسائل أو إشعارات ولا تتغير الاشتراكات.",
        )}
      />
      <CardBody className="space-y-4">
        {result === "failed" ? (
          <Alert tone="danger">
            {t("Could not save. Record a preview before enabling a rule.", "تعذر الحفظ. سجّل معاينة قبل تفعيل القاعدة.")}
          </Alert>
        ) : result === "saved" ? (
          <div role="status">
            <Alert tone="success">{t("Schedule setting saved.", "تم حفظ إعداد الجدولة.")}</Alert>
          </div>
        ) : null}
        {schedule.success ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Badge tone={schedule.data.draft_id ? "green" : "slate"}>
                {schedule.data.draft_id ? t("On", "مفعّل") : t("Off", "متوقف")}
              </Badge>
              {schedule.data.draft_id
                ? t("Enabled for the maintenance worker:", "مفعّل لعامل الصيانة:") + " " + schedule.data.name
                : t("No rule is running.", "لا توجد قاعدة قيد التشغيل.")}
            </p>
            {schedule.data.draft_id ? (
              <p className="text-sm text-muted">
                {schedule.data.last_run
                  ? t("Last recorded match count:", "آخر عدد مطابقات مسجّل:") +
                    " " +
                    new Intl.NumberFormat(locale).format(schedule.data.last_run.matches) +
                    " · " +
                    new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }).format(new Date(schedule.data.last_run.at)) +
                    " UTC"
                  : t("No evaluation recorded for this rule yet.", "لم يسجّل أي تقييم لهذه القاعدة بعد.")}
              </p>
            ) : null}
            {schedule.data.draft_id ? (
              <form action={changeAutomationSchedule.bind(null, locale)}>
                <button className={buttonClass("outline")} name="rule" value="pause">
                  {t("Pause rule", "إيقاف القاعدة")}
                </button>
              </form>
            ) : null}
            {drafts.success && drafts.data.length ? (
              <form className="flex flex-wrap items-end gap-3" action={changeAutomationSchedule.bind(null, locale)}>
                <FormField
                  label={t("Previewed rule to enable", "القاعدة المعاينة المراد تفعيلها")}
                  className="min-w-0 flex-1 basis-56"
                  required
                >
                  <Select
                    defaultValue=""
                    name="rule"
                    options={[
                      { value: "", label: t("Choose a rule", "اختر قاعدة"), disabled: true },
                      ...drafts.data.map((d) => ({ value: d.id, label: d.name + " (" + d.deadline_days + ")" })),
                    ]}
                  />
                </FormField>
                <button className={buttonClass("outline")} type="submit">
                  {t("Enable or replace rule", "تفعيل القاعدة أو استبدالها")}
                </button>
              </form>
            ) : null}
          </>
        ) : (
          <p role="status">{t("Schedule status is unavailable.", "حالة الجدولة غير متاحة.")}</p>
        )}
      </CardBody>
    </Card>
  );
}
