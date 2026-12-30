import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { HeroFalcon, HeroGuideNote } from "@/features/guide/guide";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type Crumb = { label: string; href?: string };

export function Breadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  const t = useTranslations("sectionNav");
  if (items.length === 0) return null;
  return (
    <nav aria-label={t("breadcrumb")} className={cn("mb-2", className)}>
      <ol className="flex flex-wrap items-center gap-1 text-13 text-muted">
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`} className="flex items-center gap-1">
            {i > 0 ? <ChevronRight className="size-3 rtl:rotate-180" aria-hidden /> : null}
            {item.href && i < items.length - 1 ? (
              <Link href={item.href} className="hover:text-foreground">
                {item.label}
              </Link>
            ) : (
              <span aria-current={i === items.length - 1 ? "page" : undefined} className="text-foreground">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * The only page heading. Title and count, then what the page is for, then its actions.
 * Put the primary action last; the shell already names the module, so the title is not repeated elsewhere.
 */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  meta,
  count,
  titleLevel = 1,
  className,
  hero,
  stack,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  meta?: ReactNode;
  count?: string | number;
  titleLevel?: 1 | 2;
  className?: string;
  /** The greeting of a home page: midnight gradient with the falcon. Never on a working list or form. */
  hero?: boolean;
  /** For records with long names and many actions: the title keeps the full width and the actions sit below it. */
  stack?: boolean;
}) {
  const Heading = titleLevel === 1 ? "h1" : "h2";
  return (
    <header
      className={cn(
        "mb-5",
        hero && "hero dark flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:gap-x-5 sm:px-6 md:flex-nowrap",
        className,
      )}
    >
      {hero ? <HeroFalcon className="-ms-1 size-16 sm:size-28" /> : null}
      {breadcrumbs ? <Breadcrumb items={breadcrumbs} /> : null}
      <div
        className={cn(
          "flex flex-col gap-3",
          !stack && "md:flex-row md:justify-between md:gap-6",
          hero ? "contents" : !stack && "md:items-start",
        )}
      >
        <div className={cn("min-w-0", !stack && "md:min-w-64 md:flex-1", hero && "flex-1 md:min-w-80")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Heading className="min-w-0 text-[1.5rem] leading-8 font-semibold tracking-tight [overflow-wrap:anywhere] text-foreground sm:text-page rtl:tracking-normal">
              {title}
            </Heading>
            {count !== undefined ? <span className="text-sm text-muted tabular-nums">{count}</span> : null}
            {meta ? <div className="flex flex-wrap items-center gap-2">{meta}</div> : null}
          </div>
          {description ? <p className="mt-1 max-w-[70ch] text-sm text-muted">{description}</p> : null}
          {hero ? <HeroGuideNote /> : null}
        </div>
        {actions ? (
          <div
            className={cn(
              "flex flex-wrap items-center gap-2",
              !stack && "md:max-w-[68%] md:justify-end",
              hero && "max-w-full min-w-0 max-md:basis-full md:shrink",
            )}
          >
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}

export function SectionHeader({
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
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-section font-semibold text-foreground">{title}</h2>
        {description ? <p className="mt-0.5 text-13 text-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}

/** Link-based tabs (server-friendly, preserves deep links). */
export function LinkTabs({
  tabs,
  active,
  className,
  itemClassName,
  label,
}: {
  tabs: { key: string; label: string; href: string; count?: number }[];
  active: string;
  className?: string;
  itemClassName?: string;
  /** Set when the page also has the section's own tabs. */
  label?: string;
}) {
  const t = useTranslations("sectionNav");
  return (
    <nav
      className={cn("mb-5 flex scrollbar-thin gap-1 overflow-x-auto border-b border-border", className)}
      aria-label={label ?? t("views")}
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === active ? "page" : undefined}
          className={cn(
            "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
            tab.key === active
              ? "border-action font-semibold text-foreground"
              : "border-transparent text-muted hover:text-foreground",
            itemClassName,
          )}
        >
          {tab.label}
          {tab.count !== undefined ? (
            <span className="rounded-full bg-surface-muted px-2 text-xs font-medium text-muted">{tab.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function DescriptionList({
  items,
  columns = 2,
}: {
  items: { label: string; value: ReactNode }[];
  columns?: 1 | 2 | 3;
}) {
  return (
    <dl
      className={cn("grid gap-x-6 gap-y-4", columns === 1 ? "" : columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-13 text-muted">{item.label}</dt>
          <dd className="mt-0.5 text-sm break-words text-foreground">{item.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
