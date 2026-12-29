import type { ReactNode } from "react";
import { AuthAccessFrame } from "@/components/layouts/auth-access-frame";
import s from "@/features/auth/login-form.module.css";

export function StatusPage({
  icon,
  tone = "neutral",
  title,
  body,
  action,
}: {
  icon: ReactNode;
  tone?: "neutral" | "good" | "stop";
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <AuthAccessFrame panelCopy="accountPanel">
      <div className={s.statusIcon} data-tone={tone} aria-hidden="true">
        {icon}
      </div>
      <h1 className={s.title}>{title}</h1>
      <p className={s.subtitle}>{body}</p>
      {action ? <div className="mt-8">{action}</div> : null}
    </AuthAccessFrame>
  );
}
