import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-border bg-surface shadow-xs", className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5",
        className,
      )}
    >
      <div className="min-w-0 flex-1 basis-40">
        <h2 className="text-base leading-6 font-semibold text-foreground">{title}</h2>
        {description ? <p className="mt-0.5 text-13 text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex max-w-full items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-4 sm:p-5", className)} {...props} />;
}

/** One number with its meaning. The value never breaks across lines; it scales to the card instead. */
export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
  href,
  tone = "default",
  info,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  trend?: { value: string; positive: boolean };
  href?: string;
  /** Colours the icon only; the hint must say what is wrong in words. */
  tone?: "default" | "success" | "warning" | "danger";
  /** A control explaining the number. It sits beside the card's link, never inside it. */
  info?: ReactNode;
}) {
  const toneClass = { default: "text-subtle", success: "text-success", warning: "text-warning", danger: "text-danger" }[
    tone
  ];
  const body = (
    <>
      <div className={cn("flex min-h-6 items-center gap-2", info && "pe-8")}>
        {icon ? (
          <span className={cn("shrink-0 [&_svg]:size-4", toneClass)} aria-hidden>
            {icon}
          </span>
        ) : null}
        <p className="min-w-0 text-13 font-medium text-muted">{label}</p>
      </div>
      <p className="mt-2 text-[clamp(1.25rem,11cqi,1.75rem)] leading-tight font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums">
        {value}
      </p>
      {trend || hint ? (
        <div className="mt-1 flex items-baseline gap-2 text-xs">
          {trend ? <span className={trend.positive ? "text-success" : "text-danger"}>{trend.value}</span> : null}
          {hint ? <span className="line-clamp-2 text-muted">{hint}</span> : null}
        </div>
      ) : null}
    </>
  );
  const cls = "stat-card @container block h-full rounded-xl border border-border bg-surface p-4 shadow-xs";
  const card = href ? (
    <a
      href={href}
      className={cn(cls, "transition-colors duration-150 hover:border-border-strong hover:bg-surface-muted/40")}
    >
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
  if (!info) return card;
  return (
    <div className="relative">
      {card}
      <div className="absolute end-2 top-2.5">{info}</div>
    </div>
  );
}

export function ChartCard({
  title,
  description,
  actions,
  summary,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  summary?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader title={title} description={description} actions={actions} />
      <figure className="flex-1 p-4">
        {children}
        {summary ? <figcaption className="sr-only">{summary}</figcaption> : null}
      </figure>
    </Card>
  );
}
