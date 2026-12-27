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
    <div className={cn("flex items-start justify-between gap-3 border-b border-border px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-5", className)} {...props} />;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
  href,
  tone = "default",
  emphasis = false,
  info,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  trend?: { value: string; positive: boolean };
  href?: string;
  tone?: "default" | "success" | "warning" | "danger";
  emphasis?: boolean;
  /** A control explaining the number. It sits beside the card's link, never inside it. */
  info?: ReactNode;
}) {
  const toneClass = {
    default: "bg-primary-soft text-primary-soft-foreground",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
  }[tone];
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted">{label}</p>
        {icon ? (
          <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md [&_svg]:size-4", toneClass)}>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="tabular mt-3 text-[1.7rem] font-semibold tracking-tight text-foreground">{value}</p>
      <div className="mt-1 flex items-center gap-2 text-xs">
        {trend ? <span className={trend.positive ? "text-success" : "text-danger"}>{trend.value}</span> : null}
        {hint ? (
          <span className="truncate text-muted" title={hint}>
            {hint}
          </span>
        ) : null}
      </div>
    </>
  );
  const cls = cn(
    "block rounded-xl border border-border bg-surface p-5 shadow-xs transition-shadow",
    emphasis && "crm-stat-featured",
  );
  const card = href ? (
    <a href={href} className={cn(cls, info && "h-full pb-9", "hover:shadow-md focus-visible:shadow-md")}>
      {body}
    </a>
  ) : (
    <div className={cn(cls, info && "h-full pb-9")}>{body}</div>
  );
  if (!info) return card;
  return (
    <div className="relative">
      {card}
      <div className="absolute end-2 bottom-1.5">{info}</div>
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
