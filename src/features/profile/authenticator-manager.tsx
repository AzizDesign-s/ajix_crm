"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { authenticatorNameInput, MAX_AUTHENTICATORS, type Authenticator } from "@/features/auth/authenticator-model";
import { useLocalePath } from "@/hooks/use-locale-path";
import { getBrowserClient } from "@/lib/supabase/browser";
import { formatDate } from "@/lib/utils";

type Setup = { factorId: string; qr: string; secret: string };

export function AuthenticatorManager({
  items,
  verified,
  mfaHref,
  supabaseUrl,
  supabaseKey,
}: {
  items: Authenticator[];
  verified: boolean;
  mfaHref: string;
  supabaseUrl: string;
  supabaseKey: string;
}) {
  const t = useTranslations("authenticators");
  const ta = useTranslations("auth");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const lp = useLocalePath();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const mfa = () => getBrowserClient(supabaseUrl, supabaseKey).auth.mfa;
  if (!items.length) return null;

  const begin = () => {
    const parsed = authenticatorNameInput.safeParse(name);
    if (!parsed.success) return setError(t("nameInvalid"));
    setError(null);
    start(async () => {
      const { data, error: failed } = await mfa().enroll({ factorType: "totp", friendlyName: parsed.data });
      if (failed) return setError(t(failed.code === "mfa_factor_name_conflict" ? "nameTaken" : "failed"));
      setSetup({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    });
  };
  const finish = () =>
    setup &&
    start(async () => {
      const { error: failed } = await mfa().challengeAndVerify({ factorId: setup.factorId, code: code.trim() });
      if (failed) return setError(ta("mfaInvalid"));
      setSetup(null);
      setName("");
      setCode("");
      setError(null);
      toast.success(t("added"));
      router.refresh();
    });
  const cancel = () =>
    setup &&
    start(async () => {
      await mfa().unenroll({ factorId: setup.factorId });
      setSetup(null);
      setCode("");
      setError(null);
    });

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div>
        <p className="text-sm font-medium">{t("title")}</p>
        <p className="text-xs text-muted">{t(items.length === 1 ? "onlyOne" : "hint")}</p>
      </div>
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0 break-words">
              {item.name ?? t("defaultName")}
              <span className="block text-xs text-muted">
                {t("addedOn", { date: formatDate(item.createdAt, locale) })}
              </span>
            </span>
            {verified && items.length > 1 ? (
              <ConfirmDialog
                title={t("removeTitle")}
                body={t("removeBody", { name: item.name ?? t("defaultName") })}
                confirmLabel={t("remove")}
                cancelLabel={tc("cancel")}
                destructive
                trigger={
                  <Button size="sm" variant="ghost" disabled={pending}>
                    {t("remove")}
                  </Button>
                }
                onConfirm={async () => {
                  const { error: failed } = await mfa().unenroll({ factorId: item.id });
                  if (failed) toast.error(t("failed"));
                  else toast.success(t("removed"));
                  router.refresh();
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!verified ? (
        <a href={lp(mfaHref)} className={buttonClass("outline", "sm")}>
          {t("verifyFirst")}
        </a>
      ) : setup ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            finish();
          }}
        >
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-white p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt={t("qr")} className="size-44" />
            <p className="text-center text-xs text-slate-600">{ta("mfaManualKey")}</p>
            <code className="rounded bg-slate-100 px-2 py-1 font-mono text-xs break-all text-slate-800" dir="ltr">
              {setup.secret}
            </code>
          </div>
          <FormField label={ta("mfaCode")} required>
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
            />
          </FormField>
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={pending} disabled={code.length !== 6}>
              {t("confirm")}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={cancel}>
              {tc("cancel")}
            </Button>
          </div>
        </form>
      ) : items.length < MAX_AUTHENTICATORS ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            begin();
          }}
        >
          <FormField label={t("name")} hint={t("nameHint")} className="min-w-48 flex-1">
            <Input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
          </FormField>
          <Button type="submit" size="sm" variant="outline" loading={pending}>
            {t("add")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
