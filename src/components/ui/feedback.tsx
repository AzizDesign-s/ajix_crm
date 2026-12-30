import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { ReactNode } from "react";
import { Falcon } from "@/components/motion/falcon";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-surface-sunken/70", className)} aria-hidden />;
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" aria-hidden>
      <Skeleton className="h-8 w-full" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function PageSkeleton({ label = "Loading" }: { label?: string } = {}) {
  return (
    <div className="space-y-6" role="status" aria-label={label}>
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
  icon,
  className,
  compact,
  level = 3,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
  icon?: ReactNode;
  /** 2 when nothing but the page title comes before it. */
  level?: 2 | 3;
  className?: string;
  /** One quiet line, for small panels where an illustration would outweigh the content. */
  compact?: boolean;
}) {
  const Heading = `h${level}` as const;
  if (compact)
    return (
      <div className={cn("flex flex-wrap items-center gap-3 text-sm text-muted", className)}>
        <p>{title}</p>
        {action}
      </div>
    );
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {icon ? (
        <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-surface-muted text-muted [&_svg]:size-5">
          {icon}
        </div>
      ) : (
        <Falcon mood="search" className="mb-3" />
      )}
      <Heading className="text-base font-semibold text-foreground">{title}</Heading>
      {body ? <p className="mt-1 max-w-md text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div
      className="flex flex-col items-center justify-center px-6 py-14 text-center"
      role="alert"
      data-feedback="error"
    >
      <Falcon mood="alert" className="mb-3" />
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {body ? <p className="mt-1 max-w-md text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Alert({
  tone = "info",
  title,
  children,
  className,
  action,
}: {
  tone?: "info" | "warning" | "danger" | "success";
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const Icon = tone === "danger" || tone === "warning" ? AlertTriangle : tone === "success" ? CheckCircle2 : Info;
  return (
    <div
      data-tone={tone}
      className={cn("notice flex items-start gap-3 rounded-xl px-3.5 py-3 text-sm", className)}
      role={tone === "danger" ? "alert" : "status"}
    >
      <span className="notice-icon grid size-8 shrink-0 place-items-center rounded-lg" aria-hidden>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 self-center text-foreground">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={cn("text-muted", title ? "mt-0.5" : "")}>{children}</div> : null}
      </div>
      {action}
    </div>
  );
}
