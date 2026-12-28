import {
  Bell,
  CalendarDays,
  CreditCard,
  FileText,
  Handshake,
  HardDrive,
  LifeBuoy,
  ListChecks,
  AtSign,
  Megaphone,
  BarChart3,
  ShieldCheck,
  UserPlus,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { workspaceNotificationCategory } from "./workspace-notification-model";

type Category = ReturnType<typeof workspaceNotificationCategory>;
const icons: Partial<Record<Category, LucideIcon>> = {
  activities: CalendarDays,
  meetings: CalendarDays,
  quotations: FileText,
  tasks: ListChecks,
  support: LifeBuoy,
  subscription: CreditCard,
  leads: UserPlus,
  assignments: UserPlus,
  automation: Workflow,
  mentions: AtSign,
  security: ShieldCheck,
  reports: BarChart3,
  deals: Handshake,
  invitations: Users,
  usage: HardDrive,
  announcements: Megaphone,
};

/** Decorative: the category is always written beside it. */
export function NotificationIcon({ category, unread }: { category: Category; unread?: boolean }) {
  const Icon = icons[category] ?? Bell;
  return (
    <span
      aria-hidden
      className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-surface-sunken text-muted [&_svg]:size-4"
    >
      <Icon />
      {unread ? (
        <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full border-2 border-surface bg-action" />
      ) : null}
    </span>
  );
}
