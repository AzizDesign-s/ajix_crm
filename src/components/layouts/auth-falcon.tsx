"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Falcon } from "@/components/motion/falcon";
import s from "./auth-split-frame.module.css";

export type AuthPanelCopy = "signInPanel" | "recoveryPanel" | "mfaPanel" | "invitePanel" | "accountPanel";
type Moment = "idle" | "email" | "password" | "code" | "problem";

function momentOf(target: EventTarget | null): Moment {
  if (!(target instanceof HTMLInputElement)) return "idle";
  if (target.autocomplete === "one-time-code") return "code";
  if (target.autocomplete.includes("password")) return "password";
  return target.type === "email" ? "email" : "idle";
}

/**
 * The falcon beside the sign-in forms. It reacts to the field someone is in and to a problem on the page.
 * It never reads what is typed. The form itself carries every message, so this stays silent for screen readers.
 */
export function AuthFalcon({ copy }: { copy: AuthPanelCopy }) {
  const t = useTranslations("auth.falcon");
  const root = useRef<HTMLDivElement>(null);
  const [moment, setMoment] = useState<Moment>("idle");
  const [cue, setCue] = useState(0);
  useEffect(() => {
    const frame = root.current?.closest("[data-optimus-signin]");
    if (!frame) return;
    const show = (next: Moment) => {
      setMoment(next);
      setCue((n) => n + 1);
    };
    const problem = () => frame.querySelector("[role='alert']") !== null;
    let had = problem();
    const focus = (event: Event) => show(momentOf(event.target));
    const observer = new MutationObserver(() => {
      const has = problem();
      if (has && !had) show("problem");
      had = has;
    });
    frame.addEventListener("focusin", focus);
    observer.observe(frame, { subtree: true, childList: true });
    return () => {
      frame.removeEventListener("focusin", focus);
      observer.disconnect();
    };
  }, []);
  return (
    <div ref={root} className={s.falcon} aria-hidden="true">
      <Falcon mood={moment === "problem" ? "alert" : "greet"} cue={cue} className={s.falconBird} />
      <p key={moment} className={s.falconSays}>
        {moment === "idle" ? t(copy) : t(moment)}
      </p>
    </div>
  );
}
