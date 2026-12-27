"use client";

import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getBrowserClient } from "@/lib/supabase/browser";
import { authenticators, type Authenticator } from "./authenticator-model";
import { TwoFactorHelp } from "./two-factor-help";
import s from "./login-form.module.css";

type Mode =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "verify"; factorId: string; choices: Authenticator[] }
  | { kind: "setup"; factorId: string; qr: string; secret: string }
  | { kind: "error"; message: string };

export function MfaForm({
  supabaseUrl,
  supabaseKey,
  next,
}: {
  supabaseUrl: string;
  supabaseKey: string;
  next: string;
}) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const enrolling = useRef(false);

  useEffect(() => {
    let active = true;
    const supabase = getBrowserClient(supabaseUrl, supabaseKey);
    void (async () => {
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      if (listError) return setMode({ kind: "error", message: listError.message });
      const verified = data.totp[0];
      setMode(
        verified ? { kind: "verify", factorId: verified.id, choices: authenticators(data.totp) } : { kind: "ready" },
      );
    })();
    return () => {
      active = false;
    };
  }, [supabaseUrl, supabaseKey]);

  const enroll = () => {
    if (mode.kind !== "ready" || enrolling.current) return;
    enrolling.current = true;
    setError(null);
    start(async () => {
      try {
        const supabase = getBrowserClient(supabaseUrl, supabaseKey);
        const { data, error: listError } = await supabase.auth.mfa.listFactors();
        if (listError) return setError(listError.message);
        const verified = data.totp[0];
        if (verified) return setMode({ kind: "verify", factorId: verified.id, choices: authenticators(data.totp) });
        // A unique name avoids collisions with earlier, unfinished setups.
        const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `AJIX CRM ${crypto.randomUUID()}`,
        });
        if (enrollError) return setError(enrollError.message);
        setMode({ kind: "setup", factorId: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret });
      } finally {
        enrolling.current = false;
      }
    });
  };

  const verify = () => {
    if (mode.kind !== "verify" && mode.kind !== "setup") return;
    setError(null);
    start(async () => {
      const supabase = getBrowserClient(supabaseUrl, supabaseKey);
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mode.factorId,
        code: code.trim(),
      });
      if (verifyError) return setError(t("mfaInvalid"));
      router.push(`/${locale}${next}`);
      router.refresh();
    });
  };

  return (
    <>
      <p className={s.eyebrow}>{t("signInPanel.portal")}</p>
      <h1 className={s.title}>
        {mode.kind === "setup" || mode.kind === "ready" ? t("mfaSetupTitle") : t("mfaVerifyTitle")}
        <span aria-hidden="true">.</span>
      </h1>
      <p className={s.subtitle}>
        {mode.kind === "ready"
          ? t("mfaStartSubtitle")
          : mode.kind === "setup"
            ? t("mfaSetupSubtitle")
            : t("mfaVerifySubtitle")}
      </p>
      <div className="mt-8 space-y-4">
        {mode.kind === "loading" ? <Skeleton className="h-48 w-full" /> : null}
        {mode.kind === "error" ? <Alert tone="danger">{mode.message}</Alert> : null}
        {mode.kind === "ready" ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Button type="button" className={s.signIn} size="lg" loading={pending} onClick={enroll}>
              <span>{t("mfaStart")}</span>
              {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
            </Button>
          </>
        ) : null}
        {mode.kind === "setup" ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-white p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mode.qr} alt="QR code" className="size-44" />
            <p className="text-center text-xs text-slate-600">{t("mfaManualKey")}</p>
            <code className="rounded bg-slate-100 px-2 py-1 font-mono text-xs break-all text-slate-800" dir="ltr">
              {mode.secret}
            </code>
          </div>
        ) : null}
        {mode.kind === "setup" || mode.kind === "verify" ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              verify();
            }}
          >
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {mode.kind === "verify" && mode.choices.length > 1 ? (
              <FormField label={t("mfaDevice")}>
                <Select
                  value={mode.factorId}
                  options={mode.choices.map(({ id, name }) => ({ value: id, label: name ?? t("mfaDefaultDevice") }))}
                  onChange={(e) => {
                    setCode("");
                    setMode({ ...mode, factorId: e.target.value });
                  }}
                />
              </FormField>
            ) : null}
            <div className={s.field}>
              <FormField label={t("mfaCode")} required>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  className={`${s.control} ${s.mfaCode}`}
                  dir="ltr"
                  autoFocus
                />
              </FormField>
            </div>
            <Button type="submit" className={s.signIn} size="lg" loading={pending} disabled={code.length !== 6}>
              <span>{t("verify")}</span>
              {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
            </Button>
          </form>
        ) : null}
        {mode.kind === "verify" ? <TwoFactorHelp /> : null}
      </div>
    </>
  );
}
