import { Info } from "lucide-react";
import { Tooltip } from "@/components/ui/overlay";
import type { ReactNode } from "react";
import skin from "./optimus-dashboard.module.css";

export function OptimusDashboardHero({
  title,
  eyebrow,
  description,
  icon,
  badge,
}: {
  title: string;
  eyebrow: string;
  description: string;
  icon: ReactNode;
  badge: ReactNode;
}) {
  return (
    <header className={skin.hero}>
      <div aria-hidden="true" className={skin.heroGraphic}>
        <div className={skin.orbit} />
        {icon}
      </div>
      <div className={skin.heroText}>
        <p className={skin.badge}>
          {badge}
          {eyebrow}
        </p>
        <h1>{title}</h1>
        <p className={skin.subtitle}>{description}</p>
      </div>
    </header>
  );
}

export function OptimusMetricTile({
  label,
  value,
  note,
  icon,
  tone = "gold",
  compact = false,
}: {
  label: string;
  value: string;
  note?: string;
  icon: ReactNode;
  tone?: "gold" | "blue" | "mint";
  compact?: boolean;
}) {
  return (
    <article className={skin.metric} data-tone={tone} data-compact={compact || undefined}>
      <div className={skin.metricHead}>
        <div className={skin.metricBody}>
          <h3>{label}</h3>
          <p>{value}</p>
        </div>
        <span className={skin.metricIcon} aria-hidden="true">
          {icon}
        </span>
      </div>
      {note ? <p className={skin.metricNote}>{note}</p> : null}
      {!compact ? <span aria-hidden="true" className={skin.metricFooter} /> : null}
    </article>
  );
}

export function OptimusChartHelp({ name, explanation }: { name: string; explanation: string }) {
  return (
    <Tooltip content={explanation} side="bottom" className="optimus-chart-help">
      <button className={skin.chartHelp} type="button" aria-label={name}>
        <Info aria-hidden="true" size={18} />
      </button>
    </Tooltip>
  );
}
