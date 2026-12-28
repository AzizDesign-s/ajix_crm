import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StatCard, type KpiColor } from "@/components/ui/card";
import type { KpiDetail } from "@/components/charts/kpi-explore";
import { Tooltip } from "@/components/ui/overlay";

export function OptimusMetricTile({
  label,
  value,
  note,
  icon,
  color,
  detail,
}: {
  label: string;
  value: string;
  note?: string;
  icon: ReactNode;
  color?: KpiColor;
  detail?: KpiDetail;
}) {
  return (
    <StatCard
      label={<h3 className="font-medium">{label}</h3>}
      value={value}
      hint={note}
      icon={icon}
      color={color}
      detail={detail ? { ...detail, name: label } : undefined}
    />
  );
}

export function OptimusChartHelp({ name, explanation }: { name: string; explanation: string }) {
  return (
    <Tooltip content={explanation} side="bottom" className="optimus-chart-help">
      <Button variant="ghost" size="icon-sm" aria-label={name}>
        <Info aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}
