import type { ReactNode } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  CalendarPlus,
  CreditCard,
  Database,
  Headset,
  Layers3,
  Megaphone,
  Receipt,
  Tags,
  ListChecks,
  ShieldCheck,
  Search,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import { Breadcrumb, type Crumb } from "@/components/ui/page-header";

import skin from "./optimus-commercial.module.css";
import { sparklinePoints } from "./list-kpi-chart";

import { Plug } from "lucide-react";

const icons = {
  usage: Database,
  analytics: BarChart3,
  search: Search,
  settings: Settings2,
  help: BookOpen,
  audit: ListChecks,
  security: ShieldCheck,
  integrations: Plug,
  announcements: Megaphone,
  subscriptions: CreditCard,
  packages: Tags,
  modules: Layers3,
  billing: Receipt,
  organizations: Building2,
  support: Headset,
};

type ListMetric = {
  label: string;
  value: string | number | null;
  icon?: LucideIcon;
  caption?: string;
  skipShare?: boolean;
  trend?: readonly number[];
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
      {items.map(({ label, value, icon: MetricIcon = defaults[0], caption, skipShare, trend }, i) => {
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
          <div className={skin.metric + " " + skin.listMetric} key={label}>
            <dt>
              <span aria-hidden="true" className={skin.metricIcon}>
                <Icon />
              </span>
              {label}
            </dt>
            <dd>{typeof value === "number" ? number.format(value) : (value ?? "—")}</dd>
            {caption ? <dd className={skin.metricCaption}>{caption}</dd> : null}
            <dd className={skin.metricGraphic}>
              {points && trend ? (
                <>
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
                  <span>{ar ? "جديد خلال 7 أيام" : "New in the last 7 days"}</span>
                </>
              ) : share !== null ? (
                <>
                  <div className={skin.metricTrack} aria-hidden="true">
                    <div style={{ width: share * 100 + "%" }} />
                  </div>
                  <span>{shareLabel}</span>
                </>
              ) : null}
            </dd>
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
    <section className={skin.metric + " flex flex-col gap-4 sm:p-5"}>
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden="true" className={skin.metricIcon + " shrink-0"}>
          <Icon />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description ? <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p> : null}
        </div>
      </div>
      {children ? <div className="mt-auto flex flex-wrap items-center gap-3">{children}</div> : null}
    </section>
  );
}

export const optimusMetricIcons = { total: Layers3, active: Activity, recent: CalendarPlus };

export function OptimusCommercialScreen({ children }: { children: ReactNode }) {
  return <div className={skin.screen}>{children}</div>;
}

export function OptimusCommercialHeader({
  title,
  description,
  actions,
  breadcrumbs,
  meta,
  area,
  list = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  meta?: ReactNode;
  area: keyof typeof icons;
  list?: boolean;
}) {
  const Icon = icons[area];
  return (
    <header className={list ? skin.listHeader : skin.header}>
      {breadcrumbs?.length ? <Breadcrumb items={breadcrumbs} /> : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {list ? null : (
            <span aria-hidden className={skin.headerIcon}>
              <Icon />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-xl leading-tight font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
            {description ? <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{description}</p> : null}
            {meta ? <div className="mt-2 flex flex-wrap gap-2">{meta}</div> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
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
