import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const TONES = {
  slate: "bg-surface-muted text-muted border-transparent",
  blue: "bg-info-soft text-info border-transparent",
  indigo: "bg-primary-soft text-primary-soft-foreground border-transparent",
  violet: "bg-primary-soft text-primary-soft-foreground border-transparent",
  green: "bg-success-soft text-success border-transparent",
  amber: "bg-warning-soft text-warning border-transparent",
  red: "bg-danger-soft text-danger border-transparent",
} as const;

export type Tone = keyof typeof TONES;

export function toneOf(value: string | null | undefined): Tone {
  return value && value in TONES ? (value as Tone) : "slate";
}

export function Badge({ tone = "slate", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

const STATUS_TONES: Record<string, Tone> = {
  active: "green",
  trialing: "blue",
  grace: "amber",
  suspended: "red",
  expired: "red",
  cancelled: "slate",
  archived: "slate",
  offboarding: "amber",
  draft: "slate",
  pending_approval: "amber",
  changes_requested: "amber",
  approved: "green",
  rejected: "red",
  not_sent: "slate",
  sent: "blue",
  accepted: "green",
  declined: "red",
  open: "blue",
  in_progress: "violet",
  completed: "green",
  won: "green",
  lost: "red",
  issued: "blue",
  partially_paid: "amber",
  paid: "green",
  overdue: "red",
  void: "slate",
  pending: "amber",
  denied: "red",
  revoked: "slate",
  invited: "amber",
  deactivated: "slate",
  succeeded: "green",
  failed: "red",
  dead: "red",
  queued: "slate",
  running: "blue",
  processed: "green",
  duplicate: "slate",
  ignored: "slate",
  skipped: "slate",
  not_configured: "slate",
  error: "red",
  disabled: "slate",
  low: "slate",
  medium: "blue",
  high: "amber",
  urgent: "red",
  resolved: "green",
  closed: "slate",
  waiting_on_customer: "amber",
};

/** Status badge with a dot so status is not conveyed by colour alone. */
export function StatusBadge({ status, label, tone }: { status: string; label: string; tone?: Tone }) {
  const t = tone ?? STATUS_TONES[status] ?? "slate";
  return (
    <Badge tone={t}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </Badge>
  );
}
