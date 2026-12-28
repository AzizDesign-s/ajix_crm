import type { ReactNode } from "react";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Breadcrumb, type Crumb } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import styles from "./workspace-directory-frame.module.css";

export function WorkspaceDirectoryFrame({
  mode,
  title,
  description,
  breadcrumbs,
  meta,
  actions,
  children,
  buddy,
}: {
  mode: "list" | "record" | "import" | "form";
  title: string;
  description?: string;
  breadcrumbs?: Crumb[];
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  buddy?: boolean;
}) {
  return (
    <OptimusCreateFrame
      buddy={buddy}
      title={title}
      description={description}
      breadcrumbs={breadcrumbs ? <Breadcrumb items={breadcrumbs} /> : undefined}
      actions={
        meta || actions ? (
          <div className="flex flex-wrap items-center gap-2">
            {meta}
            {actions}
          </div>
        ) : undefined
      }
      className={cn(styles.directory, mode === "list" && styles.list)}
    >
      {children}
    </OptimusCreateFrame>
  );
}
