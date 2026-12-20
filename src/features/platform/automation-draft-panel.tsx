import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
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
              <label className="grid gap-1 text-sm">
                {t("Draft name", "اسم المسودة")}
                <input required maxLength={80} name="name" className="rounded border border-border bg-surface p-2" />
              </label>
              <label className="grid gap-1 text-sm">
                {t("Deadline window", "المدة قبل الموعد")}
                <select name="days" className="rounded border border-border bg-surface p-2">
                  <option value="7">{t("7 days", "٧ أيام")}</option>
                  <option value="30">{t("30 days", "٣٠ يومًا")}</option>
                </select>
              </label>
              <button className={buttonClass("primary")} type="submit">
                {t("Save draft", "حفظ المسودة")}
              </button>
            </form>
            {status === "saved" ? (
              <p role="status">{t("Draft saved. Nothing was scheduled.", "حُفظت المسودة دون جدولة أي مهمة.")}</p>
            ) : null}
            {status === "invalid" || status === "failed" ? (
              <p role="alert">
                {t(
                  "Could not save the draft. Check your input and permissions.",
                  "تعذر حفظ المسودة. تحقق من البيانات والصلاحيات.",
                )}
              </p>
            ) : null}
            {status === "preview-recorded" ? (
              <p role="status">
                {t("Preview recorded. No notifications were sent.", "سُجلت المعاينة دون إرسال أي إشعار.")}
              </p>
            ) : null}
            {status === "preview-failed" ? (
              <p role="alert">{t("Could not record the preview.", "تعذر تسجيل المعاينة.")}</p>
            ) : null}
            <h3 className="font-medium">{t("Latest 50 drafts", "أحدث ٥٠ مسودة")}</h3>
            {drafts.data.length ? (
              <ul className="divide-y divide-border">
                {drafts.data.map((draft) => (
                  <li key={draft.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="break-all">
                      <bdi>{draft.name}</bdi>
                    </span>
                    <form action={runAutomationPreview.bind(null, locale)}>
                      <input type="hidden" name="draftId" value={draft.id} />
                      <button type="submit" className={buttonClass("outline", "sm")}>
                        {t("Run preview", "تشغيل المعاينة")} ({draft.deadline_days})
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
