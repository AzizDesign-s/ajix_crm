import type { ReactNode } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, CreditCard, Layers3, Receipt, Tags } from "lucide-react";
import { Breadcrumb, type Crumb } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import skin from "./optimus-commercial.module.css";

const icons = { subscriptions: CreditCard, packages: Tags, modules: Layers3, billing: Receipt };

export function OptimusCommercialScreen({ children }: { children: ReactNode }) {
  return <div className={skin.screen}>{children}</div>;
}

export function OptimusCommercialHeader({
  title,
  description,
  actions,
  breadcrumbs,
  meta,
  area,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  meta?: ReactNode;
  area: keyof typeof icons;
}) {
  const Icon = icons[area];
  return (
    <header className={skin.header}>
      {breadcrumbs?.length ? <Breadcrumb items={breadcrumbs} /> : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden className={skin.headerIcon}>
            <Icon />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl leading-tight font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
            {description ? <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{description}</p> : null}
            {meta ? <div className="mt-2 flex flex-wrap gap-2">{meta}</div> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

export function OptimusCommercialDetail({ children }: { children: ReactNode }) {
  return <div className={skin.detailGrid}>{children}</div>;
}

export function commercialTableLabels(locale: string, empty: string) {
  return {
    columns: locale === "ar" ? "\u0627\u0644\u0623\u0639\u0645\u062f\u0629" : "Columns",
    reset: locale === "ar" ? "\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0636\u0628\u0637" : "Reset",
    empty,
  };
}

export function OptimusSortHeading({
  label,
  href,
  direction,
}: {
  label: string;
  href: string;
  direction?: "asc" | "desc";
}) {
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowDownUp;
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 rounded-md hover:text-primary"
      aria-current={direction ? "true" : undefined}
    >
      {label}
      <Icon aria-hidden className="size-3.5" />
    </Link>
  );
}
