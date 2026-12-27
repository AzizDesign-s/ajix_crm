"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import { changeSharedLeadView } from "./shared-lead-view-action";
import { sharedLeadPresets, sharedLeadViewHref, type SharedLeadPreset } from "./shared-lead-view-model";

export function SharedLeadView({
  org,
  published,
  manageable,
  ar,
}: {
  org: string;
  published: SharedLeadPreset | null;
  manageable: boolean;
  ar: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState(published ?? "");
  const [feedback, setFeedback] = useState("");
  const router = useRouter();
  const inputId = useId();
  const label = (preset: SharedLeadPreset) =>
    preset === "high"
      ? ar
        ? "أولوية عالية، الأحدث أولاً"
        : "High priority, newest first"
      : ar
        ? "أولوية عاجلة، الأحدث أولاً"
        : "Urgent priority, newest first";
  const href = sharedLeadViewHref(published);
  if (!href && !manageable) return null;
  return (
    <details className="rounded-md border border-border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        {ar ? "عرض العملاء المحتملين المشترك" : "Shared Leads view"}
      </summary>
      <p className="text-muted-foreground my-2">
        {ar
          ? "عرض للمؤسسة. يفتح قائمة جديدة دون تغيير الصلاحيات أو إعداداتك الشخصية."
          : "Available across this workspace. Opens a fresh list without changing access or personal preferences."}
      </p>
      {href && published ? (
        <Link className={buttonClass("outline", "sm")} href={href}>
          {label(published)}
        </Link>
      ) : null}
      {manageable ? (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setFeedback("");
            startTransition(async () => {
              const ok = await changeSharedLeadView(org, choice || null).catch(() => false);
              setFeedback(
                ok
                  ? ar
                    ? "تم تحديث العرض المشترك."
                    : "Shared view updated."
                  : ar
                    ? "تعذر التحديث. تحقق من الصلاحيات والمصادقة الثنائية."
                    : "Could not update. Check permissions and two-factor verification.",
              );
              if (ok) router.refresh();
            });
          }}
        >
          <div>
            <label htmlFor={inputId} className="mb-1 block font-medium">
              {ar ? "العرض المنشور" : "Published view"}
            </label>
            <Select
              id={inputId}
              value={choice}
              onChange={(e) => setChoice(e.target.value as SharedLeadPreset | "")}
              disabled={pending}
              options={[
                { value: "", label: ar ? "غير منشور" : "Not published" },
                ...sharedLeadPresets.map((preset) => ({ value: preset, label: label(preset) })),
              ]}
            />
          </div>
          <Button type="submit" size="sm" disabled={pending || choice === (published ?? "")}>
            {choice ? (ar ? "نشر للمؤسسة" : "Publish to workspace") : ar ? "إلغاء النشر" : "Unpublish"}
          </Button>
          <p role="status" className="text-muted-foreground w-full">
            {feedback}
          </p>
        </form>
      ) : null}
    </details>
  );
}
