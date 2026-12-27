import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/overlay";

export function OptimusMetricTile({
  label,
  value,
  note,
  icon,
}: {
  label: string;
  value: string;
  note?: string;
  icon: ReactNode;
}) {
  return <StatCard label={<h3 className="font-medium">{label}</h3>} value={value} hint={note} icon={icon} />;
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
