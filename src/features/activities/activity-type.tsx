import {
  Bell,
  CalendarDays,
  CornerUpRight,
  ListChecks,
  Mail,
  MessageCircle,
  Phone,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const icons: Record<string, LucideIcon> = {
  task: ListChecks,
  call: Phone,
  meeting: CalendarDays,
  follow_up: CornerUpRight,
  reminder: Bell,
  email: Mail,
  whatsapp: MessageCircle,
};

/** One colour per kind of work, the same in the list, the calendar and the detail page. */
export const activityTypeColor: Record<string, string> = {
  meeting: "bg-primary-soft text-primary-soft-foreground border-primary/30",
  call: "bg-info-soft text-info border-info/30",
  task: "bg-surface-muted text-foreground border-border",
  follow_up: "bg-warning-soft text-warning border-warning/30",
  reminder: "bg-danger-soft text-danger border-danger/30",
  email: "bg-surface-muted text-muted border-border",
  whatsapp: "bg-success-soft text-success border-success/30",
};

/** Always shown beside the type in words, so it is hidden from screen readers. */
export function ActivityTypeIcon({ type, className }: { type: string; className?: string }) {
  const Icon = icons[type] ?? ListChecks;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-lg border [&_svg]:size-3.5",
        activityTypeColor[type] ?? activityTypeColor.task,
        className,
      )}
    >
      <Icon />
    </span>
  );
}
