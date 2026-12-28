import { ChartNoAxesColumn, Handshake, UserPlus, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Disclosure } from "@/components/ui/disclosure";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const icons: Record<string, LucideIcon> = {
  leads: UserPlus,
  sales: ChartNoAxesColumn,
  customers: Handshake,
  people: Users,
};

export type ReportNavGroup = { key: string; title?: string; items: { key: string; label: string; href: string }[] };

/** A list of reports beside the report. Below desktop width it folds, so the figures stay near the top. */
export function ReportNav({
  label,
  choose,
  current,
  groups,
  footer,
}: {
  label: string;
  choose: string;
  current: string;
  groups: ReportNavGroup[];
  footer?: ReactNode;
}) {
  const list = (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
      {groups
        .filter((group) => group.items.length)
        .map((group) => {
          const Icon = icons[group.key];
          return (
            <div key={group.key} className="min-w-0">
              {group.title ? (
                <p className="mb-1 flex items-center gap-2 px-3 text-xs font-semibold text-muted">
                  {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
                  {group.title}
                </p>
              ) : null}
              <ul>
                {group.items.map((item) => (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      aria-current={item.key === current ? "page" : undefined}
                      className={cn(
                        "flex min-h-9 items-center rounded-md px-3 py-1.5 text-sm break-words transition-colors",
                        item.key === current
                          ? "bg-primary-soft font-medium text-primary-soft-foreground"
                          : "text-muted hover:bg-surface-muted hover:text-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      {footer}
    </div>
  );
  return (
    <div className="min-w-0 xl:self-start">
      <nav aria-label={label} className="hidden rounded-xl border border-border bg-surface p-2 py-3 shadow-xs xl:block">
        {list}
      </nav>
      <nav aria-label={label} className="rounded-xl border border-border bg-surface p-2 shadow-xs xl:hidden">
        <Disclosure label={choose}>{list}</Disclosure>
      </nav>
    </div>
  );
}
