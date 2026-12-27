"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveMonthlySalesTarget } from "./monthly-sales-target-action";
import { saveFiscalSalesTarget } from "./fiscal-sales-target-action";
export function MonthlySalesTargetForm({
  org,
  month,
  currency,
  current,
  locale,
  fiscal,
}: {
  org: string;
  month: string;
  currency: string;
  current: number | string | null;
  locale: string;
  fiscal?: {
    kind: "quarter" | "year";
    period_end: string;
    fiscal_start_month: number;
    timezone: string;
    expected: string | null;
  };
}) {
  const router = useRouter(),
    [pending, start] = useTransition(),
    [message, setMessage] = useState("");
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const tf = useTranslations("fiscalSalesTargets");
  const notice = {
    conflict: tf("conflict"),
    saved: t("Target saved.", "تم حفظ الهدف."),
    stale: fiscal
      ? tf("stale")
      : t("The month or currency changed. Refresh before saving.", "تغير الشهر أو العملة. حدّث الصفحة قبل الحفظ."),
    unchanged: t("No change.", "لا يوجد تغيير."),
    unavailable: t("Could not save the target.", "تعذر حفظ الهدف."),
    invalid: t(
      "Enter a positive amount with up to two decimal places.",
      "أدخل مبلغاً موجباً بمنزلتين عشريتين على الأكثر.",
    ),
  };
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const target = new FormData(event.currentTarget).get("target");
        start(async () => {
          try {
            const result = fiscal
              ? await saveFiscalSalesTarget({ org, period_start: month, currency, target, ...fiscal })
              : await saveMonthlySalesTarget({ org, month, currency, target });
            setMessage(notice[result]);
            if (result === "saved") router.refresh();
          } catch {
            setMessage(notice.unavailable);
          }
        });
      }}
    >
      <label className="min-w-40 flex-1 space-y-1 text-sm">
        <span>
          {fiscal ? tf("target") : t("Monthly target", "الهدف الشهري")} ({currency})
        </span>
        <Input
          name="target"
          dir="ltr"
          type="text"
          inputMode="decimal"
          maxLength={15}
          defaultValue={current ?? ""}
          required
        />
      </label>
      <Button type="submit" disabled={pending}>
        {t("Save target", "حفظ الهدف")}
      </Button>
      <p className="w-full text-sm" role="status">
        {pending ? t("Saving…", "جارٍ الحفظ…") : message}
      </p>
    </form>
  );
}
