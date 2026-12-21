import type { ReactNode } from "react";
import { Breadcrumb, type Crumb } from "@/components/ui/page-header";

export function WorkspaceAdminHeader({
  title,
  description,
  actions,
  breadcrumbs,
  icon,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  icon: ReactNode;
}) {
  return (
    <header className="mb-5 rounded-xl border border-border bg-surface p-5 shadow-xs sm:p-6">
      {breadcrumbs && <Breadcrumb items={breadcrumbs} />}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary [&>svg]:size-5"
          >
            {icon}
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{title}</h1>
            {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}
