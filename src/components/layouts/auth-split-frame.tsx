import type { ReactNode } from "react";
import s from "./auth-split-frame.module.css";

function BackdropTraces({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 700 360" focusable="false">
      <path d="M-100 345C79 328 103 146 270 106S534 125 757 -22" />
      <path d="M-93 322C76 307 106 128 270 88S530 107 744 -37" />
      <path d="M-86 299C73 286 109 110 270 70S526 89 731 -52" />
      <path d="M-79 276C70 265 112 92 270 52S522 71 718 -67" />
      <path d="M-72 253C67 244 115 74 270 34S518 53 705 -82" />
      <circle cx="270" cy="106" r="3" fill="currentColor" stroke="none" />
      <circle cx="105" cy="184" r="2.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function AuthBackdrop() {
  return (
    <div className={s.backdrop} aria-hidden="true" data-auth-backdrop>
      <BackdropTraces className={s.traces + " " + s.traceTop} />
      <BackdropTraces className={s.traces + " " + s.traceBottom} />
    </div>
  );
}

export function AuthSplitFrame({
  panel,
  controls,
  children,
  footer,
}: {
  panel: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className={s.viewport}>
      <AuthBackdrop />
      <div className={s.frame}>
        <section className={s.formPane}>
          {controls ? <div className={s.controls}>{controls}</div> : null}
          <div className={s.formContent}>
            {children}
            {footer && <div className={s.footer}>{footer}</div>}
          </div>
        </section>
        {panel}
      </div>
    </main>
  );
}
