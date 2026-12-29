import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { runAutomationPreview } from "./automation-preview-action";
import { createClient } from "@/lib/supabase/server";
import { saveAutomationDraft } from "./automation-draft-action";
import { automationDraftRows } from "./automation-draft-model";

export async function AutomationDraftPanel({ locale, status }: { locale: string; status: unknown }) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const result = await (await createClient()).rpc("list_platform_automation_drafts");
  const drafts = automationDraftRows.safeParse(result.data);
  return (
    <Card>
      <CardHeader
        title={t("Subscription deadline drafts", "مسودات مواعيد الاشتراكات")}
        description={t(
          "Save a deadline definition for later review. Drafts never run, schedule jobs, or send notifications.",
          "احفظ تعريف الموعد للمراجعة لاحقًا. لا تُشغّل المسودات أي مهام ولا تجدولها ولا ترسل إشعارات.",
        )}
      />
      <CardBody className="space-y-4">
        {result.error || !drafts.success ? (
          <ErrorState title={t("Could not load saved drafts", "تعذر تحميل المسودات المحفوظة")} />
        ) : (
          <>
            <form action={saveAutomationDraft.bind(null, locale)} className="flex flex-wrap items-end gap-3">
              <FormField label={t("Draft name", "اسم المسودة")} className="min-w-0 flex-1 basis-56" required>
                <Input maxLength={80} name="name" />
              </FormField>
              <FormField label={t("Deadline window", "المدة قبل الموعد")} className="basis-40">
                <Select
                  name="days"
                  options={[
                    { value: "7", label: t("7 days", "٧ أيام") },
                    { value: "30", label: t("30 days", "٣٠ يومًا") },
                  ]}
                />
              </FormField>
              <button className={buttonClass("primary")} type="submit">
                {t("Save draft", "حفظ المسودة")}
              </button>
            </form>
            {status === "saved" ? (
              <div role="status">
                <Alert tone="success">
                  {t("Draft saved. Nothing was scheduled.", "حُفظت المسودة دون جدولة أي مهمة.")}
                </Alert>
              </div>
            ) : null}
            {status === "invalid" || status === "failed" ? (
              <Alert tone="danger">
                {t(
                  "Could not save the draft. Check your input and permissions.",
                  "تعذر حفظ المسودة. تحقق من البيانات والصلاحيات.",
                )}
              </Alert>
            ) : null}
            {status === "preview-recorded" ? (
              <div role="status">
                <Alert tone="success">
                  {t("Preview recorded. No notifications were sent.", "سُجلت المعاينة دون إرسال أي إشعار.")}
                </Alert>
              </div>
            ) : null}
            {status === "preview-failed" ? (
              <Alert tone="danger">{t("Could not record the preview.", "تعذر تسجيل المعاينة.")}</Alert>
            ) : null}
            <h3 className="text-sm font-semibold">{t("Latest 50 drafts", "أحدث ٥٠ مسودة")}</h3>
            {drafts.data.length ? (
              <ul className="divide-y divide-border">
                {drafts.data.map((draft) => (
                  <li key={draft.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">
                        <bdi>{draft.name}</bdi>
                      </p>
                      <p className="text-xs text-muted">
                        {draft.deadline_days === 7
                          ? t("Next 7 days", "الأيام السبعة المقبلة")
                          : t("Next 30 days", "الأيام الثلاثون المقبلة")}
                      </p>
                    </div>
                    <form action={runAutomationPreview.bind(null, locale)}>
                      <input type="hidden" name="draftId" value={draft.id} />
                      <button
                        type="submit"
                        className={buttonClass("outline", "sm")}
                        aria-label={t("Run preview", "تشغيل المعاينة") + ": " + draft.name}
                      >
                        {t("Run preview", "تشغيل المعاينة")}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("No drafts yet.", "لا توجد مسودات بعد.")}</p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
