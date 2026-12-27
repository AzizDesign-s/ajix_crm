"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { updateHelpAudience } from "./platform-help-audience-action";
export function HelpAudienceControl({
  id,
  audience,
  locale,
}: {
  id: string;
  audience: "internal" | "workspace";
  locale: string;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const target = audience === "internal" ? "workspace" : "internal";
  const label =
    target === "workspace"
      ? t("Set customer audience", "اختيار جمهور العملاء")
      : t("Set staff-only audience", "اختيار الموظفين فقط");
  return (
    <div className="space-y-2">
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="sm">
            {label}
          </Button>
        }
        title={label}
        body={
          target === "workspace"
            ? t(
                "After review and publication, every eligible customer workspace can read this version. Do not include customer-specific or staff-only data. Changing the audience resets review.",
                "بعد المراجعة والنشر، تستطيع جميع مساحات العملاء المؤهلة قراءة هذا الإصدار. لا تدرج بيانات خاصة بعميل أو بالموظفين. تغيير الجمهور يعيد المراجعة إلى البداية.",
              )
            : t(
                "This draft will be staff-only after publication. Existing published versions are unchanged until superseded. Changing the audience resets review.",
                "ستكون هذه المسودة للموظفين فقط بعد النشر. تظل الإصدارات المنشورة الحالية دون تغيير حتى استبدالها. تغيير الجمهور يعيد المراجعة إلى البداية.",
              )
        }
        confirmLabel={label}
        cancelLabel={t("Go back", "رجوع")}
        onConfirm={async () => {
          const result = await updateHelpAudience({ id, audience: target, confirmed: true }).catch(
            () => "unavailable" as const,
          );
          setNotice(
            result === "updated"
              ? t("Audience saved. Submit this version for review.", "تم حفظ الجمهور. أرسل هذا الإصدار للمراجعة.")
              : result === "unchanged"
                ? t("Audience was already selected.", "هذا الجمهور محدد بالفعل.")
                : t(
                    "Could not change the audience. Refresh and try again.",
                    "تعذر تغيير الجمهور. حدّث الصفحة وحاول مجددًا.",
                  ),
          );
          if (result === "updated" || result === "unchanged") router.refresh();
          return true;
        }}
      />
      <p role="status" className={notice ? "text-sm text-muted" : "sr-only"}>
        {notice}
      </p>
    </div>
  );
}
