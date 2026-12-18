import type { ReactNode } from "react";

export function StatusPage({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div>
      <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary [&_svg]:size-6">
        {icon}
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted">{body}</p>
      {action ? <div className="mt-8">{action}</div> : null}
    </div>
  );
}
