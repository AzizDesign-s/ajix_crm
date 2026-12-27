"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Input } from "@/components/ui/input";
import { changePlatformHelpLifecycle, reviewPlatformHelp, savePlatformHelp } from "./platform-help-editor-actions";

import type { PlatformHelpArticle } from "./platform-help-editor-model";

type Draft = Pick<
  PlatformHelpArticle,
  | "id"
  | "title_en"
  | "title_ar"
  | "body_en"
  | "body_ar"
  | "review_state"
  | "may_review"
  | "audience"
  | "review_generation"
>;
export function PlatformHelpEditor({ locale, draft }: { locale: string; draft?: Draft }) {
  const ar = locale === "ar";
  const [pending, start] = useTransition();
  const [result, setResult] = useState<boolean>();
  function submit(form: FormData) {
    start(async () => setResult(await savePlatformHelp(form)));
  }
  return (
    <details className="min-w-0 space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
      <summary className="cursor-pointer rounded text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring">
        {draft ? (ar ? "تعديل المسودة" : "Edit draft") : ar ? "مسودة جديدة" : "New draft"}
      </summary>
      <form action={submit}>
        {draft ? <input type="hidden" name="id" value={draft.id} /> : null}
        <fieldset disabled={pending} className="grid gap-4 lg:grid-cols-2">
          {(["en", "ar"] as const).map((lang) => (
            <div className="min-w-0 space-y-3" key={lang}>
              <label className="block text-sm">
                {lang === "en" ? "English title" : "العنوان بالعربية"}
                <Input
                  name={"title_" + lang}
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  required
                  maxLength={140}
                  defaultValue={draft?.[`title_${lang}`]}
                />
              </label>
              <label className="block text-sm">
                {lang === "en" ? "English article" : "المقال بالعربية"}
                <textarea
                  className="block w-full rounded-lg border border-border bg-surface-muted p-3"
                  name={"body_" + lang}
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  required
                  rows={5}
                  maxLength={12000}
                  defaultValue={draft?.[`body_${lang}`]}
                />
              </label>
            </div>
          ))}
          <Button type="submit" className="justify-self-start">
            {ar ? "حفظ المسودة" : "Save draft"}
          </Button>
        </fieldset>
      </form>
      {draft && (draft.review_state === undefined || draft.review_state === "approved") ? (
        <form action={submit} className="space-y-2 border-t border-border pt-3">
          <input type="hidden" name="id" value={draft.id} />
          <input type="hidden" name="intent" value="publish" />
          <input type="hidden" name="audience" value={draft.audience ?? "internal"} />
          <input type="hidden" name="generation" value={draft.review_generation ?? ""} />
          <fieldset disabled={pending} className="space-y-2">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" value="yes" required />
              {draft.audience === "workspace"
                ? ar
                  ? "أوافق على نشر النسخة المعتمدة لجميع مساحات العملاء المؤهلة. لا تُنشر التعديلات غير المحفوظة."
                  : "Publish this approved version to all eligible customer workspaces. Unsaved changes are not included."
                : ar
                  ? "نشر النسخة المحفوظة للموظفين فقط. لا تُنشر التعديلات غير المحفوظة."
                  : "Publish the saved version to platform staff only. Unsaved edits are not included."}
            </label>
            <Button type="submit" variant="outline">
              {ar ? "نشر المقال" : "Publish article"}
            </Button>
          </fieldset>
        </form>
      ) : null}
      {draft?.review_state ? <ReviewControls locale={locale} draft={draft} /> : null}
      {result !== undefined ? (
        <p role="status" className="text-sm">
          {result
            ? ar
              ? "تم الحفظ."
              : "Saved."
            : ar
              ? "تعذر الحفظ. تحقق من الحقول والصلاحيات."
              : "Couldn't save. Check the fields and your permissions."}
        </p>
      ) : null}
    </details>
  );
}

export function PlatformHelpLifecycleControls({
  locale,
  id,
  archived,
  revisionExists,
}: {
  locale: string;
  id: string;
  archived: boolean;
  revisionExists: boolean;
}) {
  const ar = locale === "ar";
  const [failed, setFailed] = useState(false);
  const invoke = async (intent: "archive" | "revise") => {
    const data = new FormData();
    data.set("id", id);
    data.set("intent", intent);
    data.set("confirm", "yes");
    const ok = await changePlatformHelpLifecycle(data);
    setFailed(!ok);
    return ok;
  };
  const items = [
    {
      intent: "revise",
      show: !revisionExists,
      label: ar ? "إنشاء مراجعة" : "Create revision",
      body: ar
        ? "تنشئ نسخة مسودة دون تغيير المقال المنشور."
        : "Copy both languages into a draft. The current publication stays as it is.",
    },
    {
      intent: "archive",
      show: !archived,
      label: ar ? "أرشفة المقال" : "Archive article",
      body: ar
        ? "يُخفى المقال عن القراء وتبقى نسخته محفوظة."
        : "Hide this version from readers while preserving it in editorial history.",
    },
  ] as const;
  return (
    <div className="flex flex-wrap gap-2">
      {items
        .filter((item) => item.show)
        .map((item) => (
          <ConfirmDialog
            key={item.intent}
            trigger={
              <Button variant="outline" size="sm">
                {item.label}
              </Button>
            }
            title={item.label}
            body={item.body}
            confirmLabel={item.label}
            cancelLabel={ar ? "إلغاء" : "Cancel"}
            onConfirm={() => invoke(item.intent)}
          />
        ))}
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          {ar ? "تعذر حفظ التغيير. حدّث الصفحة وأعد المحاولة." : "Couldn't save the change. Refresh and try again."}
        </p>
      ) : null}
    </div>
  );
}

function ReviewControls({ locale, draft }: { locale: string; draft: Draft }) {
  const ar = locale === "ar";
  const [failed, setFailed] = useState(false);
  const state = draft.review_state;
  const states = ar
    ? { draft: "مسودة", submitted: "قيد المراجعة", changes_requested: "مطلوب تعديلات", approved: "موافق عليه" }
    : { draft: "Draft", submitted: "In review", changes_requested: "Changes requested", approved: "Approved" };
  const actions = [
    {
      intent: "submit",
      label: ar ? "إرسال للمراجعة" : "Submit for review",
      show: state === "draft" || state === "changes_requested",
    },
    { intent: "approve", label: ar ? "موافقة" : "Approve", show: state === "submitted" && draft.may_review },
    {
      intent: "request_changes",
      label: ar ? "طلب تعديلات" : "Request changes",
      show: state === "submitted" && draft.may_review,
    },
  ] as const;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      {state ? <p className="text-sm font-medium">{states[state]}</p> : null}
      <p className="text-xs text-muted">
        {ar
          ? "يلزم حساب مؤهل آخر للمراجعة. يؤدي حفظ التعديلات إلى إعادة المسودة للمراجعة."
          : "A second eligible account must review this version. Saving edits resets the review."}
      </p>
      <div className="flex flex-wrap gap-2">
        {actions
          .filter((a) => a.show)
          .map((a) => (
            <ConfirmDialog
              key={a.intent}
              title={a.label}
              confirmLabel={a.label}
              cancelLabel={ar ? "إلغاء" : "Cancel"}
              trigger={
                <Button size="sm" variant="outline">
                  {a.label}
                </Button>
              }
              onConfirm={async () => {
                const data = new FormData();
                data.set("id", draft.id);
                data.set("audience", draft.audience ?? "internal");
                if (draft.review_generation !== undefined) data.set("generation", String(draft.review_generation));
                data.set("intent", a.intent);
                data.set("confirm", "yes");
                const ok = await reviewPlatformHelp(data);
                setFailed(!ok);
                return ok;
              }}
            />
          ))}
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          {ar ? "تعذر تحديث المراجعة." : "Couldn't update review."}
        </p>
      ) : null}
    </div>
  );
}
