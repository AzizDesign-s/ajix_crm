import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Small labelled figures that belong to one card. Use StatCard for the headline numbers of a page. */
export function Figures({
  items,
  className,
}: {
  items: { label: ReactNode; value: ReactNode; note?: ReactNode; tone?: "danger" | "success" }[];
  className?: string;
}) {
  return (
    <dl className={cn("grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2", className)}>
      {items.map((item, index) => (
        <div key={index} className="@container min-w-0 rounded-lg bg-surface-muted px-3 py-2.5">
          <dt className="text-xs break-words text-muted">{item.label}</dt>
          <dd
            className={cn(
              "mt-0.5 text-[clamp(0.75rem,10.5cqi,1rem)] leading-6 font-semibold break-words tabular-nums",
              item.tone === "danger" && "text-danger",
              item.tone === "success" && "text-success",
            )}
          >
            {item.value}
            {item.note ? <span className="block text-xs font-normal text-muted">{item.note}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** How far along something is. The same amount must also be written next to it. */
export function Meter({ label, percent, className }: { label: string; percent: number; className?: string }) {
  const filled = Math.max(0, Math.min(100, percent));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(filled)}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-sunken", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none",
          filled >= 100 ? "bg-success" : "bg-action",
        )}
        style={{ width: filled + "%" }}
      />
    </div>
  );
}
