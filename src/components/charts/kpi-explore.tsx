"use client";

import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useFormatLocale } from "@/components/format-locale";
import { buttonClass } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { AreaChartView, BarChartView } from ".";

export type KpiDetail = {
  /** What the number counts, in one sentence. */
  explanation?: string;
  points: { label: string; value: number }[];
  /** What one point measures, for example "New organizations". */
  measure: string;
  /** Over time, or how it divides into parts. */
  shape: "trend" | "parts";
  currency?: string;
  href?: string;
  hrefLabel?: string;
};

/** Covers a figure card. Pressing it opens the story behind the number. */
export function KpiExplore({
  name,
  value,
  hint,
  detail,
  color,
}: {
  name: string;
  value: string;
  hint?: string;
  detail: KpiDetail;
  color: number;
}) {
  const t = useTranslations("charts");
  const locale = useFormatLocale();
  const { points, shape, currency, measure } = detail;
  const format = (n: number) => (currency ? formatCurrency(n, currency, locale) : formatNumber(n, locale));
  const best = points.reduce((a, b) => (b.value > a.value ? b : a), points[0]!);
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const latest = points.at(-1)!;
  const facts =
    shape === "trend"
      ? [
          [t("highest"), format(best.value), best.label],
          [t("average"), format(Math.round((total / points.length) * 100) / 100), t("perPeriod")],
          [t("latest"), format(latest.value), latest.label],
        ]
      : [
          [t("largest"), best.label, format(best.value)],
          [
            t("shareOfAll"),
            total > 0 ? formatNumber(Math.round((best.value / total) * 100), locale) + "%" : "—",
            best.label,
          ],
          [t("total"), format(total), measure],
        ];
  return (
    <Modal
      size="lg"
      title={name}
      description={detail.explanation}
      trigger={
        <button
          type="button"
          aria-label={t("explore", { name })}
          className="kpi-open absolute inset-0 z-1 cursor-pointer rounded-[inherit]"
        />
      }
      footer={
        detail.href ? (
          <a href={detail.href} className={buttonClass("primary")}>
            {detail.hrefLabel ?? t("openRecords")}
            <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
          </a>
        ) : undefined
      }
    >
      <p className="text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
      <h3 className="mt-5 mb-2 text-13 font-semibold">{measure}</h3>
      {shape === "trend" ? (
        <AreaChartView
          data={points}
          xKey="label"
          areas={[{ key: "value", label: measure }]}
          currency={currency}
          wholeNumbers={!currency}
          height={220}
          color={color}
        />
      ) : (
        <BarChartView
          data={points}
          xKey="label"
          bars={[{ key: "value", label: measure }]}
          currency={currency}
          wholeNumbers={!currency}
          horizontal
          height={Math.max(160, points.length * 36 + 40)}
          color={color}
        />
      )}
      <dl className="mt-4 grid gap-2 sm:grid-cols-3">
        {facts.map(([term, main, note]) => (
          <div key={term} className="rounded-lg bg-surface-muted px-3 py-2.5">
            <dt className="text-xs text-muted">{term}</dt>
            <dd className="mt-0.5 text-sm font-semibold break-words tabular-nums">
              {main}
              <span className="block text-xs font-normal text-muted">{note}</span>
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
