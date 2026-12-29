import type { ReactNode } from "react";
import { Activity, CalendarPlus, Layers3, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";

import { Link } from "@/i18n/navigation";
import skin from "./optimus-commercial.module.css";
import { sparklinePoints } from "./list-kpi-chart";

type ListMetric = {
  label: string;
  value: string | number | null;
  icon?: LucideIcon;
  caption?: string;
  skipShare?: boolean;
  trend?: readonly number[];
  /** Which chart colour the card wears, when its place in the row would say the wrong thing. */
  color?: 1 | 2 | 3 | 4 | 5;
  /** Opens the list already narrowed to what this figure counts. */
  href?: string;
};

const defaults = [Layers3, Activity, CalendarPlus];

export function OptimusListMetrics({
  items,
  locale,
  percentageBase,
}: {
  items: ListMetric[];
  locale: string;
  percentageBase?: number;
}) {
  const number = new Intl.NumberFormat(locale);
  const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const total = percentageBase ?? items[0]?.value;
  const ar = locale === "ar";

  return (
    <dl className={skin.metrics}>
      {items.map(({ label, value, icon: MetricIcon = defaults[0], caption, skipShare, trend, href, color }, i) => {
        const Icon = items[i]?.icon ?? defaults[i % defaults.length] ?? MetricIcon ?? Activity;
        const share =
          !skipShare &&
          typeof total === "number" &&
          total > 0 &&
          typeof value === "number" &&
          value >= 0 &&
          value <= total
            ? value / total
            : null;
        const points = trend && trend.length > 1 ? sparklinePoints(trend) : null;
        const shareLabel =
          share === null ? "" : ar ? pct.format(share) + " من الإجمالي" : pct.format(share) + " of total";
        const trendLabel = ar
          ? "الاشتراكات الجديدة خلال 7 أيام، من الأقدم إلى الأحدث"
          : "New subscriptions over 7 days, oldest to newest";
        return (
          <div className={skin.metric} key={label} data-kpi={color ?? [2, 3, 5, 1, 4][i % 5]}>
            <dt>
              <Icon aria-hidden />
              {href ? (
                <Link href={href} className={skin.metricLink}>
                  {label}
                </Link>
              ) : (
                label
              )}
            </dt>
            <dd>{typeof value === "number" ? number.format(value) : (value ?? "—")}</dd>
            {caption ? <dd className={skin.metricCaption}>{caption}</dd> : null}
            {points && trend ? (
              <dd className={skin.metricCaption}>
                <svg
                  className={skin.metricSparkline}
                  viewBox="0 0 160 32"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={trendLabel + ": " + trend.map((n) => number.format(n)).join(", ")}
                >
                  <polygon points={"0,32 " + points + " 160,32"} />
                  <polyline points={points} vectorEffect="non-scaling-stroke" />
                </svg>
                {ar ? "جديد خلال 7 أيام" : "New in the last 7 days"}
              </dd>
            ) : share !== null && i > 0 ? (
              <dd className={skin.metricCaption}>
                <span aria-hidden className={skin.metricShare}>
                  <span style={{ inlineSize: share * 100 + "%" }} />
                </span>
                {shareLabel}
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

export function OptimusOverviewPanel({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-subtle" />
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
        </div>
      </div>
      {children ? <div className="mt-auto flex flex-wrap items-center gap-3">{children}</div> : null}
    </Card>
  );
}

export const optimusMetricIcons = { total: Layers3, active: Activity, recent: CalendarPlus };

export function OptimusCommercialScreen({ children }: { children: ReactNode }) {
  return <div className={skin.screen}>{children}</div>;
}

export function OptimusCommercialDetail({ children }: { children: ReactNode }) {
  return <div className={skin.detailGrid}>{children}</div>;
}

export function commercialTableLabels(locale: string, empty: string) {
  return {
    columns: locale === "ar" ? "\u0627\u0644\u0623\u0639\u0645\u062f\u0629" : "Columns",
    reset: locale === "ar" ? "\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0636\u0628\u0637" : "Reset",
    empty,
  };
}
