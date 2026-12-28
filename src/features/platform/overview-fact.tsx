import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One fact in the summary line, with a bar when it counts towards a limit. Place inside a dl. */
export function OverviewFact({
  icon,
  label,
  value,
  used,
  children,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  /** Share of the limit already used, from 0 to 1. The value itself must state both numbers. */
  used?: number;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0 px-4 py-3.5 sm:px-5">
      <dt className="flex items-center gap-2 text-13 text-muted [&_svg]:size-4 [&_svg]:shrink-0">
        <span aria-hidden>{icon}</span>
        {label}
      </dt>
      <dd className="mt-1 text-lg font-semibold break-words tabular-nums">{value}</dd>
      {used !== undefined ? (
        <dd aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
          <span
            className={cn("block h-full rounded-full", used >= 0.9 ? "bg-danger" : "bg-chart-3")}
            style={{ width: Math.min(100, Math.max(0, used * 100)) + "%" }}
          />
        </dd>
      ) : null}
      {children ? <dd className="mt-2 flex flex-wrap items-center gap-2">{children}</dd> : null}
    </div>
  );
}
