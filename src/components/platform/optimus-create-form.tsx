import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import styles from "./optimus-create-form.module.css";

export { OptimusField, OptimusFieldsetHelp } from "./optimus-field";

export function OptimusCreateSummary({
  title,
  items,
}: {
  title: string;
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <Card className={styles.summary}>
      <h2>{title}</h2>
      <dl>
        {items.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
export function optimusCreateButtonClass(kind: "primary" | "secondary" = "primary") {
  return buttonClass(kind === "primary" ? "gradient" : "secondary", "md");
}

export function OptimusCreateFrame({
  title,
  description,
  icon,
  children,
  footer,
  aside,
  breadcrumbs,
  actions,
  titleLevel = 1,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  aside?: ReactNode;
  breadcrumbs?: ReactNode;
  actions?: ReactNode;
  titleLevel?: 1 | 2;
  className?: string;
}) {
  const Heading = titleLevel === 1 ? "h1" : "h2";
  return (
    <div className={cn(styles.frame, className)}>
      {breadcrumbs}
      <header className={styles.header}>
        <div className={styles.headerDetails}>
          {icon ? (
            <span className={styles.icon} aria-hidden>
              {icon}
            </span>
          ) : null}
          <div className={styles.headerText}>
            <Heading className={styles.heading}>{title}</Heading>
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      <div className={cn(styles.body, aside && styles.hasAside)}>
        {aside ? <aside className={styles.aside}>{aside}</aside> : null}
        <div className={styles.content}>{children}</div>
      </div>
      {footer ? <footer className={styles.footer}>{footer}</footer> : null}
    </div>
  );
}

export function OptimusCreateSection({
  title,
  description,
  icon,
  children,
  className,
  titleId,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  titleId?: string;
}) {
  return (
    <section className={cn(styles.section, className)} aria-labelledby={titleId}>
      <header className={styles.sectionHeader}>
        {icon ? (
          <span className={styles.icon} aria-hidden>
            {icon}
          </span>
        ) : null}
        <div className={styles.headerText}>
          <h2 id={titleId} tabIndex={titleId ? -1 : undefined} className={styles.sectionHeading}>
            {title}
          </h2>
          {description ? <p className={styles.sectionDescription}>{description}</p> : null}
        </div>
      </header>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

export function OptimusCreateRail({
  label,
  items,
}: {
  label: string;
  items: { key: string; title: string; description?: string; href?: string; current?: boolean; completed?: boolean }[];
}) {
  return (
    <Card className="overflow-hidden rounded-xl">
      <nav aria-label={label} className="p-3 sm:p-4">
        <h2 className="px-1 pb-2 text-xs font-semibold tracking-wide text-muted">{label}</h2>
        <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-1">
          {items.map((item, index) => {
            const rowClass = cn(
              "flex min-w-0 items-start gap-2 rounded-lg px-2 py-2 text-muted",
              item.current && "bg-primary-soft text-foreground",
            );
            const content = (
              <>
                <span
                  aria-hidden
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-md border border-border text-xs font-semibold",
                    item.current && "border-primary/25 text-primary",
                  )}
                >
                  {item.completed ? <Check className="size-3.5" /> : String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0">
                  <span className="block pt-0.5 text-xs font-semibold break-words sm:text-sm">{item.title}</span>
                  {item.description ? (
                    <span className="mt-0.5 hidden text-xs leading-5 text-muted lg:block">{item.description}</span>
                  ) : null}
                </span>
              </>
            );
            return (
              <li key={item.key} aria-current={item.current && !item.href ? "step" : undefined}>
                {item.href ? (
                  <a
                    href={item.href}
                    aria-current={item.current ? "location" : undefined}
                    className={cn(rowClass, "hover:bg-surface-muted")}
                  >
                    {content}
                  </a>
                ) : (
                  <div className={rowClass}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </Card>
  );
}
