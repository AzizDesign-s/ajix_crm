import Image from "next/image";
import type { ReactNode } from "react";
import { Falcon } from "@/components/motion/falcon";
import s from "./auth-split-frame.module.css";

export function AuthSplitFrame({
  panel,
  mobileBrand,
  controls,
  children,
  footer,
}: {
  panel: ReactNode;
  mobileBrand?: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className={s.viewport} data-optimus-signin>
      <section className={s.formPane}>
        {mobileBrand ? <div className={s.mobileBrand}>{mobileBrand}</div> : null}
        {controls ? <div className={s.controls}>{controls}</div> : null}
        <div className={s.formContent}>
          <div className={s.logoRow}>
            <div className={s.logo}>
              <Image src="/ajix-admin-full-logo.svg" alt="AJIX CRM" width={224} height={29} unoptimized />
            </div>
            <Falcon className={s.smallFalcon} />
          </div>
          {children}
          {footer ? <footer className={s.footer}>{footer}</footer> : null}
        </div>
      </section>
      {panel}
    </main>
  );
}
