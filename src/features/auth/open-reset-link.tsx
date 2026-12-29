"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alert } from "@/components/ui/feedback";
import { Button, buttonClass } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { openEmailedReset } from "./actions";
import s from "./login-form.module.css";
import { resetLinkTokens, type ResetLinkTokens } from "./reset-link-model";

/** Opens a reset link an administrator requested. Its one-time details arrive after "#" and never reach a log. */
export function OpenResetLink() {
  const t = useTranslations("auth");
  const router = useRouter();
  const tokens = useRef<ResetLinkTokens | null>(null);
  const [state, setState] = useState<"reading" | "ready" | "expired">("reading");
  const [pending, start] = useTransition();
  useEffect(() => {
    // Strict mode runs this twice; keep what the first pass read before the address was cleaned.
    tokens.current ??= resetLinkTokens(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname);
    setState(tokens.current ? "ready" : "expired");
  }, []);
  return (
    <>
      <p className={s.eyebrow}>{t("recoveryPanel.portalBadge")}</p>
      <h1 className={s.title}>
        {t("resetTitle")}
        <span aria-hidden="true">.</span>
      </h1>
      <div className="mt-6 space-y-4">
        {state === "expired" ? (
          <>
            <Alert tone="danger">{t("passwordErrors.expired")}</Alert>
            <Link href="/forgot-password" className={buttonClass("primary", "lg", "w-full")}>
              {t("openResetNew")}
            </Link>
          </>
        ) : (
          <>
            <p className={s.subtitle}>{t("openResetBody")}</p>
            <Button
              size="lg"
              className={s.signIn}
              disabled={state !== "ready"}
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = tokens.current ? await openEmailedReset(tokens.current) : null;
                  if (r?.ok) router.replace("/reset-password");
                  else setState("expired");
                })
              }
            >
              {t("openReset")}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
