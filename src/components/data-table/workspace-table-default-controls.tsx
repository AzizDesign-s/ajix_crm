"use client";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { RecordColumnLayout } from "./record-column-visibility-model";
import { changeWorkspaceTableDefault } from "./workspace-table-default-action";

export type WorkspaceTableDefaults = {
  entity: "leads" | "contacts" | "deals" | "companies" | "products";
  workspace?: unknown;
  role?: unknown;
  roleAvailable?: boolean;
  canManageRole?: boolean;
  roleChoices?: { id: string; name: string; hasDefault: boolean }[];
  account?: unknown;
  canManage: boolean;
  verified: boolean;
  available: boolean;
};
export function WorkspaceTableDefaultControls({
  scope,
  layout,
  defaults,
}: {
  scope: string;
  layout: RecordColumnLayout;
  defaults: WorkspaceTableDefaults;
}) {
  const ar = useLocale() === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const router = useRouter();
  const [review, stage] = useState<"save" | "clear">();
  const [feedback, setFeedback] = useState<{ failed: boolean; text: string }>();
  const [pending, start] = useTransition();
  if (!defaults.canManage) return null;
  function confirm(op: "save" | "clear") {
    setFeedback(undefined);
    start(async () => {
      try {
        const { order, hidden, density } = layout;
        const result = await changeWorkspaceTableDefault(
          defaults.entity,
          scope,
          op,
          op === "save" ? { order, hidden, density } : undefined,
        );
        if (!result.ok) throw new Error();
        stage(undefined);
        setFeedback({
          failed: false,
          text: t("Workspace default updated.", "تم تحديث التخطيط الافتراضي لمساحة العمل."),
        });
        router.refresh();
      } catch {
        setFeedback({
          failed: true,
          text: t("Could not change the workspace default.", "تعذر تعديل التخطيط الافتراضي لمساحة العمل."),
        });
      }
    });
  }
  return (
    <section className="mt-3 max-w-64 space-y-2 border-t border-border pt-2">
      <h3 className="text-sm font-semibold">
        {defaults.entity === "leads"
          ? t("Workspace Leads default", "التخطيط الافتراضي للعملاء المحتملين")
          : defaults.entity === "deals"
            ? t("Workspace Deals default", "الإعداد الافتراضي للصفقات في مساحة العمل")
            : defaults.entity === "companies"
              ? t("Workspace Companies default", "التخطيط الافتراضي للشركات")
              : defaults.entity === "products"
                ? t("Workspace Products default", "التخطيط الافتراضي للمنتجات")
                : t("Workspace Contacts default", "التخطيط الافتراضي لجهات الاتصال")}
      </h3>
      <p className="text-xs text-muted">
        {t(
          "Shares only column order, visibility and spacing. Personal layouts still take priority.",
          "تتم مشاركة ترتيب الأعمدة وظهورها وتباعدها فقط. تبقى التخطيطات الشخصية ذات الأولوية.",
        )}
      </p>
      {!defaults.available ? (
        <p className="text-xs text-muted">
          {t("Workspace defaults are unavailable.", "التخطيطات الافتراضية لمساحة العمل غير متاحة.")}
        </p>
      ) : !defaults.verified ? (
        <Link
          className="text-sm text-primary underline"
          href={"/mfa?next=" + encodeURIComponent("/app/" + defaults.entity)}
        >
          {t("Verify to manage the default", "تحقق لإدارة التخطيط الافتراضي")}
        </Link>
      ) : review ? (
        <>
          <p className="text-xs">
            {review === "save"
              ? t(
                  "Use the current layout for workspace members without a personal layout?",
                  "استخدم التخطيط الحالي لمن ليس لديهم تخطيط شخصي؟",
                )
              : t(
                  "Remove the workspace default without changing personal layouts?",
                  "أزل التخطيط الافتراضي دون تغيير التخطيطات الشخصية؟",
                )}
          </p>
          <div className="flex flex-wrap gap-1">
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => stage(undefined)}>
              {t("Cancel", "إلغاء")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={review === "clear" ? "danger-outline" : "primary"}
              loading={pending}
              onClick={() => confirm(review)}
            >
              {t("Confirm", "تأكيد")}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="outline" onClick={() => stage("save")}>
            {t("Set as workspace default", "اجعله التخطيط الافتراضي")}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={!defaults.workspace} onClick={() => stage("clear")}>
            {t("Clear workspace default", "مسح التخطيط الافتراضي")}
          </Button>
        </div>
      )}
      {feedback ? (
        <p role={feedback.failed ? "alert" : "status"} className="text-xs">
          {feedback.text}
        </p>
      ) : null}
    </section>
  );
}
