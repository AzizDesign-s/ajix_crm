"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { previewFullSeatImpact } from "./full-seat-impact-actions";
import type { FullSeatImpact } from "./full-seat-impact-model";

export function FullSeatImpactDetails({ impact, locale }: { impact: FullSeatImpact; locale: string }) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const number = new Intl.NumberFormat(locale),
    date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const states = {
    renewal_unavailable: t(
      "No upcoming renewal date is recorded. The reduction cannot be projected.",
      "لا يوجد موعد تجديد قادم مسجل. لا يمكن توقع التخفيض.",
    ),
    no_numeric_limit: t(
      "No numeric Full seat limit is recorded. The new limit cannot be projected.",
      "لا يوجد حد عددي مسجل للمقاعد الكاملة. لا يمكن توقع الحد الجديد.",
    ),
    exceeds_limit: t(
      "The requested reduction exceeds the current effective limit.",
      "عدد المقاعد المطلوب تخفيضها أكبر من الحد الحالي.",
    ),
    illustrative: t(
      "Illustrative only: assumes today’s active and reserved seats are unchanged. No capacity or billing change is applied.",
      "تقدير توضيحي فقط يفترض بقاء المقاعد النشطة والمحجوزة كما هي اليوم. لم يتغير حد المقاعد أو الفوترة.",
    ),
  };
  const rows = [
    [t("Seats in use", "المقاعد النشطة"), number.format(impact.current_active)],
    [t("Seats reserved", "المقاعد المحجوزة"), number.format(impact.current_reserved)],
    [
      t("Current effective limit", "الحد الفعلي الحالي"),
      impact.effective_limit === null ? "—" : number.format(impact.effective_limit),
    ],
    [
      t("Requested change", "التغيير المطلوب"),
      (impact.kind === "increase" ? "+" : "−") + number.format(impact.quantity),
    ],
    [
      t("Hypothetical limit", "الحد الافتراضي"),
      impact.projected_limit === null ? "—" : number.format(impact.projected_limit),
    ],
    [
      t("Upcoming renewal", "التجديد القادم"),
      impact.renewal_at ? date.format(new Date(impact.renewal_at)) + " UTC" : "—",
    ],
  ];
  return (
    <div className="space-y-2 rounded-lg border border-border p-3 text-sm" aria-live="polite">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {impact.projected_shortfall ? (
        <p className="text-danger">
          {t(
            "Shortfall if applied using today’s seat usage:",
            "العجز عند تطبيق التغيير بناء على استخدام المقاعد اليوم:",
          )}{" "}
          {number.format(impact.projected_shortfall)}
        </p>
      ) : null}
      <p className="text-muted">{states[impact.projection_state]}</p>
      <p className="font-medium">
        {t("Quote required", "يلزم عرض سعر")} · {impact.currency}
      </p>
      <p className="text-muted">
        {t(
          "A contracted per-seat rate is not recorded. No price or proration has been calculated.",
          "لا يوجد سعر تعاقدي مسجل لكل مقعد. لم يتم حساب تكلفة أو سعر نسبي.",
        )}
      </p>
    </div>
  );
}

export function PendingFullSeatImpact({
  scope,
  target,
  kind,
  quantity,
  locale,
}: {
  scope: "workspace" | "platform";
  target: string;
  kind: FullSeatImpact["kind"];
  quantity: number;
  locale: string;
}) {
  const [pending, start] = useTransition(),
    [impact, setImpact] = useState<FullSeatImpact | null | undefined>(undefined);
  const ar = locale === "ar";
  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              setImpact(await previewFullSeatImpact({ scope, target, kind, quantity }));
            } catch {
              setImpact(null);
            }
          })
        }
      >
        {ar ? "معاينة أثر التغيير" : "Preview seat impact"}
      </Button>
      {impact === null ? (
        <p role="status" className="text-sm text-muted">
          {ar ? "تعذر تحميل معاينة الأثر." : "Seat impact is unavailable."}
        </p>
      ) : impact ? (
        <FullSeatImpactDetails impact={impact} locale={locale} />
      ) : null}
    </div>
  );
}
