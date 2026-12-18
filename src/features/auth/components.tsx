"use client";

import { ArrowRight, LockKeyhole, Mail } from "lucide-react";
import s from "./login-form.module.css";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { acceptInvitationAction, requestPasswordReset, signInAction, updatePasswordAction } from "./actions";

function useFormState() {
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  return { error, setError, fieldErrors, setFieldErrors, pending, start };
}

export function LoginForm({ next, admin }: { next?: string; admin?: boolean }) {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { error, setError, pending, start } = useFormState();

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const result = await signInAction({ email: form.get("email"), password: form.get("password"), next });
      if (!result.ok) return setError(result.error);
      router.push(`/${locale}${result.data.redirect}`);
      router.refresh();
    });
  };

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.125rem]">{t("loginTitle")}</h1>
      <p className="mt-1 text-sm text-muted">{admin ? t("adminLoginSubtitle") : t("loginSubtitle")}</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className={s.floating}>
          <FormField label={tc("email")} required>
            <Input className={s.control} name="email" type="email" autoComplete="email" dir="ltr" placeholder=" " />
          </FormField>
          <span className={s.fieldIcon} aria-hidden="true">
            <Mail size={17} />
          </span>
        </div>
        <div className={s.floating}>
          <FormField label={t("password")} required>
            <PasswordInput className={s.control} name="password" autoComplete="current-password" placeholder=" " />
          </FormField>
          <span className={s.fieldIcon} aria-hidden="true">
            <LockKeyhole size={17} />
          </span>
        </div>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-xs font-medium text-primary hover:underline">
            {t("forgotPassword")}
          </Link>
        </div>
        <Button type="submit" className={`h-11 w-full ${s.signIn}`} size="lg" loading={pending}>
          {pending ? t("signingIn") : t("signIn")}
          {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
        </Button>
      </form>
    </>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const { error, setError, pending, start } = useFormState();
  const [sent, setSent] = useState(false);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.125rem]">{t("forgotTitle")}</h1>
      <p className="mt-1 text-sm text-muted">{t("forgotSubtitle")}</p>
      {sent ? (
        <Alert tone="success" className="mt-8">
          {t("resetSent")}
        </Alert>
      ) : (
        <form
          className="mt-8 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const email = new FormData(e.currentTarget).get("email");
            start(async () => {
              const r = await requestPasswordReset({ email });
              if (r.ok) setSent(true);
              else setError(r.error);
            });
          }}
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <FormField label={tc("email")} required>
            <Input name="email" type="email" autoComplete="email" dir="ltr" />
          </FormField>
          <Button type="submit" className="h-11 w-full" size="lg" loading={pending}>
            {t("sendResetLink")}
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t("backToLogin")}
        </Link>
      </p>
    </>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const { error, setError, fieldErrors, setFieldErrors, pending, start } = useFormState();
  const [done, setDone] = useState(false);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.125rem]">{t("resetTitle")}</h1>
      <p className="mt-1 text-sm text-muted">{t("passwordRules")}</p>
      {done ? (
        <div className="mt-8 space-y-4">
          <Alert tone="success">{t("passwordUpdated")}</Alert>
          <Link href="/" className="block text-center text-sm font-medium text-primary hover:underline">
            {t("backToLogin")}
          </Link>
        </div>
      ) : (
        <form
          className="mt-8 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            start(async () => {
              const r = await updatePasswordAction({ password: form.get("password"), confirm: form.get("confirm") });
              if (r.ok) setDone(true);
              else {
                setError(r.error);
                setFieldErrors(r.fieldErrors ?? {});
              }
            });
          }}
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <FormField label={t("newPassword")} error={fieldErrors.password} required>
            <PasswordInput name="password" autoComplete="new-password" />
          </FormField>
          <FormField label={t("confirmPassword")} error={fieldErrors.confirm} required>
            <PasswordInput name="confirm" autoComplete="new-password" />
          </FormField>
          <Button type="submit" className="h-11 w-full" size="lg" loading={pending}>
            {t("updatePassword")}
          </Button>
        </form>
      )}
    </>
  );
}

export function AcceptInviteForm({
  token,
  invitation,
  signedInEmail,
}: {
  token: string;
  invitation: { email: string; full_name: string | null; organization_name: string | null; role_name: string };
  signedInEmail: string | null;
}) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const { error, setError, fieldErrors, setFieldErrors, pending, start } = useFormState();
  const wrongAccount = signedInEmail && signedInEmail.toLowerCase() !== invitation.email.toLowerCase();

  const submit = (payload: Record<string, unknown>) =>
    start(async () => {
      const r = await acceptInvitationAction({ token, ...payload });
      if (!r.ok) {
        setError(r.error);
        setFieldErrors(r.fieldErrors ?? {});
        return;
      }
      router.push(`/${locale}${r.data.redirect}`);
      router.refresh();
    });

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.125rem]">
        {t("inviteTitle", { organization: invitation.organization_name ?? "AJIX" })}
      </h1>
      <p className="mt-1 text-sm text-muted">{t("inviteSubtitle", { role: invitation.role_name })}</p>
      <div className="mt-8 space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {wrongAccount ? (
          <Alert tone="warning">{t("inviteWrongAccount", { email: signedInEmail })}</Alert>
        ) : signedInEmail ? (
          <Button className="h-11 w-full" size="lg" loading={pending} onClick={() => submit({})}>
            {t("acceptInvite")}
          </Button>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              submit({ full_name: f.get("full_name"), password: f.get("password"), confirm: f.get("confirm") });
            }}
          >
            <p className="text-sm font-medium">{t("inviteAccount", { email: invitation.email })}</p>
            <FormField label={t("fullName")} required>
              <Input name="full_name" defaultValue={invitation.full_name ?? ""} autoComplete="name" />
            </FormField>
            <FormField label={t("newPassword")} hint={t("passwordRules")} error={fieldErrors.password} required>
              <PasswordInput name="password" autoComplete="new-password" />
            </FormField>
            <FormField label={t("confirmPassword")} error={fieldErrors.confirm} required>
              <PasswordInput name="confirm" autoComplete="new-password" />
            </FormField>
            <Button type="submit" className="h-11 w-full" size="lg" loading={pending}>
              {t("acceptInvite")}
            </Button>
            <p className="text-center text-xs text-muted">
              <Link
                href={`/login?next=${encodeURIComponent(`/accept-invite?token=${token}`)}`}
                className="text-primary hover:underline"
              >
                {t("inviteSignInInstead")}
              </Link>
            </p>
          </form>
        )}
      </div>
    </>
  );
}
