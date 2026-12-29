"use client";

import { ArrowRight, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import s from "./login-form.module.css";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Alert } from "@/components/ui/feedback";
import { Button, buttonClass } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { signOut } from "@/features/shell/actions";
import { passwordErrorKey, passwordFieldErrorKeys } from "./password-error-model";
import { inviteErrorKey, inviteFieldErrorKeys } from "./invite-error-model";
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
  const { error, setError, fieldErrors, setFieldErrors, pending, start } = useFormState();

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setFieldErrors({});
    start(async () => {
      const result = await signInAction({ email: form.get("email"), password: form.get("password"), next });
      if (!result.ok) {
        if (result.code === "validation" && result.fieldErrors) {
          setFieldErrors({
            ...(result.fieldErrors.email ? { email: t("signInPanel.emailHelp") } : {}),
            ...(result.fieldErrors.password ? { password: t("signInPanel.passwordHelp") } : {}),
          });
          return;
        }
        setError(
          result.code === "invalid_credentials"
            ? t("invalidCredentials")
            : result.code === "rate_limited"
              ? t("tooManyAttempts")
              : result.code === "unconfirmed"
                ? t("signInPanel.verifyEmailHelp")
                : t("signInPanel.genericError"),
        );
        return;
      }
      router.push(`/${locale}${result.data.redirect}`);
      router.refresh();
    });
  };

  return (
    <>
      <p className={s.eyebrow}>{t("signInPanel.portal")}</p>
      <h1 className={s.title}>
        {t("loginTitle")}
        <span aria-hidden="true">.</span>
      </h1>
      <p className={s.subtitle}>{admin ? t("adminLoginSubtitle") : t("loginSubtitle")}</p>
      <form onSubmit={onSubmit} className={s.form} noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className={s.field}>
          <FormField label={tc("email")} error={fieldErrors.email} required>
            <Input
              className={s.control}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@company.com"
            />
          </FormField>
          <span className={s.fieldIcon} aria-hidden="true">
            <Mail size={17} />
          </span>
        </div>
        <div className={s.field}>
          <FormField label={t("password")} error={fieldErrors.password} required>
            <PasswordInput
              className={s.control}
              name="password"
              autoComplete="current-password"
              placeholder={t("signInPanel.passwordPlaceholder")}
            />
          </FormField>
          <span className={s.fieldIcon} aria-hidden="true">
            <LockKeyhole size={17} />
          </span>
        </div>
        <div className={s.recovery}>
          <Link href="/forgot-password" className="text-xs font-medium text-primary hover:underline">
            {t("forgotPassword")}
          </Link>
        </div>
        <Button type="submit" className={s.signIn} size="lg" loading={pending}>
          <span>{pending ? t("signingIn") : t("signIn")}</span>
          {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
        </Button>
      </form>
      <div className={s.securityDivider}>{t("signInPanel.footer")}</div>
      <div className={s.securityNote}>
        <ShieldCheck size={18} aria-hidden="true" />
        <p>{t("signInPanel.accessNote")}</p>
      </div>
    </>
  );
}

export function ForgotPasswordForm({ expired = false }: { expired?: boolean }) {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const { error, setError, pending, start } = useFormState();
  const [sent, setSent] = useState(false);
  return (
    <>
      <p className={s.eyebrow}>{t("signInPanel.portal")}</p>
      <h1 className={s.title}>
        {t("forgotTitle")}
        <span aria-hidden="true">.</span>
      </h1>
      <p className={s.subtitle}>{t("forgotSubtitle")}</p>
      {expired && !sent ? (
        <Alert tone="warning" className="mt-8">
          {t("resetLinkExpired")}
        </Alert>
      ) : null}
      {sent ? (
        <Alert tone="success" className="mt-8">
          {t("resetSent")} {t("resetSameBrowser")}
        </Alert>
      ) : (
        <form
          className={s.form}
          onSubmit={(e) => {
            e.preventDefault();
            const email = new FormData(e.currentTarget).get("email");
            start(async () => {
              setError(null);
              const r = await requestPasswordReset({ email });
              if (r.ok) setSent(true);
              else setError(t(r.code === "validation" ? "signInPanel.emailHelp" : passwordErrorKey(r.code)));
            });
          }}
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className={s.field}>
            <FormField label={tc("email")} required>
              <Input
                className={s.control}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="name@company.com"
              />
            </FormField>
            <span className={s.fieldIcon} aria-hidden="true">
              <Mail size={17} />
            </span>
          </div>
          <Button type="submit" className={s.signIn} size="lg" loading={pending}>
            <span>{t("sendResetLink")}</span>
            {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
          </Button>
        </form>
      )}
      <p className="mt-6 text-start text-sm">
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
      <p className={s.eyebrow}>{t("recoveryPanel.portalBadge")}</p>
      <h1 className={s.title}>
        {t("resetTitle")}
        <span aria-hidden="true">.</span>
      </h1>
      <p className={s.subtitle}>{t("passwordRules")}</p>
      {done ? (
        <div className="mt-8 space-y-4">
          <Alert tone="success">{t("passwordUpdated")}</Alert>
          <Link href="/" className={buttonClass("primary", "lg", "w-full")}>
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
              setError(null);
              setFieldErrors({});
              const r = await updatePasswordAction({ password: form.get("password"), confirm: form.get("confirm") });
              if (r.ok) setDone(true);
              else {
                setError(t(passwordErrorKey(r.code)));
                setFieldErrors(
                  Object.fromEntries(
                    Object.entries(passwordFieldErrorKeys(r.fieldErrors)).map(([field, key]) => [field, t(key)]),
                  ),
                );
              }
            });
          }}
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {(["password", "confirm"] as const).map((name) => (
            <div key={name} className={s.field}>
              <FormField
                label={t(name === "password" ? "newPassword" : "confirmPassword")}
                error={fieldErrors[name]}
                required
              >
                <PasswordInput className={s.control} name={name} autoComplete="new-password" />
              </FormField>
              <span className={s.fieldIcon} aria-hidden="true">
                <LockKeyhole size={17} />
              </span>
            </div>
          ))}
          <Button type="submit" className={s.signIn} size="lg" loading={pending}>
            <span>{t("updatePassword")}</span>
            {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
          </Button>
        </form>
      )}
    </>
  );
}

export function InviteLinkUnavailable() {
  const t = useTranslations("auth");
  return (
    <>
      <p className={s.eyebrow}>{t("invitePanel.portalBadge")}</p>
      <h1 className={s.title}>{t("acceptInvite")}</h1>
      <div className={s.form}>
        <Alert tone="danger">{t("inviteInvalid")}</Alert>
        <Link href="/login" className={buttonClass("outline", "lg", "w-full")}>
          {t("backToLogin")}
        </Link>
      </div>
    </>
  );
}

export function AcceptInviteForm({
  token,
  invitation,
  signedInEmail,
  useFragment = false,
}: {
  useFragment?: boolean;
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
      setError(null);
      setFieldErrors({});
      const r = await acceptInvitationAction({ token, ...payload });
      if (!r.ok) {
        setError(t(inviteErrorKey(r.code)));
        setFieldErrors(Object.fromEntries(inviteFieldErrorKeys(r.fieldErrors).map(([field, key]) => [field, t(key)])));
        return;
      }
      router.push(`/${locale}${r.data.redirect}`);
      router.refresh();
    });

  return (
    <>
      <p className={s.eyebrow}>{t("invitePanel.portalBadge")}</p>
      <h1 className={s.title}>{t("inviteTitle", { organization: invitation.organization_name ?? "AJIX" })}</h1>
      <p className={s.subtitle}>{t("inviteSubtitle", { role: invitation.role_name })}</p>
      <div className="mt-8 space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {wrongAccount ? (
          <>
            <Alert tone="warning">{t("inviteWrongAccount", { email: signedInEmail })}</Alert>
            <Button
              className="w-full"
              variant="outline"
              size="lg"
              loading={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await signOut();
                  if (r.ok) router.refresh();
                  else setError(r.error);
                })
              }
            >
              {t("inviteSwitchAccount")}
            </Button>
          </>
        ) : signedInEmail ? (
          <Button className={s.signIn} size="lg" loading={pending} onClick={() => submit({})}>
            <span>{t("acceptInvite")}</span>
            {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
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
            <p className="text-sm font-medium wrap-anywhere">{t("inviteAccount", { email: invitation.email })}</p>
            <FormField label={t("fullName")} error={fieldErrors.full_name} required>
              <Input
                className={s.control}
                name="full_name"
                maxLength={120}
                defaultValue={invitation.full_name ?? ""}
                autoComplete="name"
              />
            </FormField>
            <FormField label={t("newPassword")} hint={t("passwordRules")} error={fieldErrors.password} required>
              <PasswordInput className={s.control} name="password" autoComplete="new-password" />
            </FormField>
            <FormField label={t("confirmPassword")} error={fieldErrors.confirm} required>
              <PasswordInput className={s.control} name="confirm" autoComplete="new-password" />
            </FormField>
            <Button type="submit" className={s.signIn} size="lg" loading={pending}>
              <span>{t("acceptInvite")}</span>
              {!pending && <ArrowRight className={s.arrow} aria-hidden="true" />}
            </Button>
            <p className="text-center text-xs text-muted">
              <Link
                href={useFragment ? "/login" : `/login?next=${encodeURIComponent(`/accept-invite?token=${token}`)}`}
                target={useFragment ? "_blank" : undefined}
                rel={useFragment ? "noopener noreferrer" : undefined}
                className="text-primary hover:underline"
              >
                {useFragment
                  ? locale === "ar"
                    ? "هل لديك حساب؟ سجّل الدخول في علامة تبويب جديدة ثم حدّث هذه الصفحة."
                    : "Already have an account? Sign in in a new tab, then refresh this page."
                  : t("inviteSignInInstead")}
              </Link>
            </p>
          </form>
        )}
      </div>
    </>
  );
}
