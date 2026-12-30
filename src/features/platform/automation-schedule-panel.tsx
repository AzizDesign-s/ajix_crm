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
        title={t("Daily count", "العدد اليومي")}
        description={t(
          "Off until you turn it on. When on, the CRM counts the chosen check once a day (UTC) and keeps the number. It sends no email or notice and changes no subscription.",
          "متوقف حتى تفعّله. عند التفعيل يحسب النظام الفحص المختار مرة في اليوم (بتوقيت UTC) ويحفظ العدد. لا يرسل بريدًا أو إشعارًا ولا يغيّر أي اشتراك.",
        )}
      />
      <CardBody className="space-y-4">
        {result === "failed" ? (
          <Alert tone="danger">
            {t(
              "Could not save. Press Count now on the check once before you turn it on.",
              "تعذر الحفظ. اضغط احسب الآن على الفحص مرة قبل تفعيله.",
            )}
          </Alert>
        ) : result === "saved" ? (
          <div role="status">
            <Alert tone="success">{t("Daily count saved.", "تم حفظ العدد اليومي.")}</Alert>
          </div>
        ) : null}
        {schedule.success ? (
          <>
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Badge tone={schedule.data.draft_id ? "green" : "slate"}>
                {schedule.data.draft_id ? t("On", "مفعّل") : t("Off", "متوقف")}
              </Badge>
              {schedule.data.draft_id
                ? t("Counted every day:", "يُحسب يوميًا:") + " " + schedule.data.name
                : t("No check is counted daily.", "لا يوجد فحص يُحسب يوميًا.")}
            </p>
            {schedule.data.draft_id ? (
              <p className="text-sm text-muted">
                {schedule.data.last_run
                  ? t("Latest count:", "آخر عدد:") +
                    " " +
                    new Intl.NumberFormat(locale).format(schedule.data.last_run.matches) +
                    " · " +
                    new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }).format(new Date(schedule.data.last_run.at)) +
                    " UTC"
                  : t("Not counted yet.", "لم يُحسب بعد.")}
              </p>
            ) : null}
            {schedule.data.draft_id ? (
              <form action={changeAutomationSchedule.bind(null, locale)}>
                <button className={buttonClass("outline")} name="rule" value="pause">
                  {t("Turn off", "إيقاف")}
                </button>
              </form>
            ) : null}
            {drafts.success && drafts.data.length ? (
              <form className="flex flex-wrap items-end gap-3" action={changeAutomationSchedule.bind(null, locale)}>
                <FormField
                  label={t("Check to count daily", "الفحص المطلوب حسابه يوميًا")}
                  className="min-w-0 flex-1 basis-56"
                  required
                >
                  <Select
                    defaultValue=""
                    name="rule"
                    options={[
                      { value: "", label: t("Choose a check", "اختر فحصًا"), disabled: true },
                      ...drafts.data.map((d) => ({ value: d.id, label: d.name + " (" + d.deadline_days + ")" })),
                    ]}
                  />
                </FormField>
                <button className={buttonClass("outline")} type="submit">
                  {t("Turn on", "تفعيل")}
                </button>
              </form>
            ) : null}
          </>
        ) : (
          <p role="status">{t("The daily count is unavailable.", "العدد اليومي غير متاح.")}</p>
        )}
      </CardBody>
    </Card>
  );
}
