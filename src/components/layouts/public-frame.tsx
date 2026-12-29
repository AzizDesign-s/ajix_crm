import Image from "next/image";
import type { ReactNode } from "react";
import { Falcon, type FalconMood } from "@/components/motion/falcon";
import { cn } from "@/lib/utils";
import { AuthPreferences } from "./auth-preferences";
import { PoweredByBrand } from "./powered-by-brand";
import s from "./public-frame.module.css";

/** Pages outside the CRM shell: a floating AJIX bar, the content, and who made it. */
export function PublicFrame({
  children,
  center,
  width = "wide",
}: {
  children: ReactNode;
  center?: boolean;
  width?: "narrow" | "wide";
}) {
  return (
    <div className={s.page}>
      <header className={s.bar}>
        <span className={s.logo}>
          <Image src="/ajix-admin-full-logo.svg" alt="AJIX CRM" width={160} height={21} unoptimized />
        </span>
        <AuthPreferences variant="toggle" />
      </header>
      <main className={cn(s.main, center && s.center)} data-width={width}>
        {children}
      </main>
      <footer className={s.footer}>
        <PoweredByBrand />
      </footer>
    </div>
  );
}

/** A page with one message: what happened and what to do next. */
export function PublicMessage({
  mood,
  title,
  body,
  action,
  role,
}: {
  mood: FalconMood;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <section className={s.message} role={role}>
      <Falcon mood={mood} className="size-32" />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{title}</h1>
      {body ? <div className="mt-2 max-w-md text-muted">{body}</div> : null}
      {action ? <div className="mt-7 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </section>
  );
}

/** Half and half: what this page is for on the AJIX side, the task itself on the other. */
export function PublicSplit({
  mood = "greet",
  title,
  body,
  steps,
  current = 0,
  children,
}: {
  mood?: FalconMood;
  title: string;
  body: string;
  steps?: readonly string[];
  /** Index of the step in progress; the number of steps when all are finished. */
  current?: number;
  children: ReactNode;
}) {
  return (
    <div className={s.split}>
      <section className={cn("hero dark", s.side)}>
        <Falcon mood={mood} className="size-20 lg:size-28" />
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
        </div>
        {steps ? (
          <ol className={s.steps}>
            {steps.map((step, index) => (
              <li
                key={step}
                data-state={index < current ? "done" : index === current ? "current" : "next"}
                aria-current={index === current ? "step" : undefined}
              >
                <span aria-hidden="true">{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        ) : null}
      </section>
      <div className={s.task}>{children}</div>
    </div>
  );
}
