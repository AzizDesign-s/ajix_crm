"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/input";
import { passwordErrorKey, passwordFieldErrorKeys } from "@/features/auth/password-error-model";
import { useAction } from "@/hooks/use-action";
import { useLocalePath } from "@/hooks/use-locale-path";
import { changePassword } from "./actions";
import { signOutAllSessions } from "./sign-out-all-sessions";
import { ConfirmDialog } from "@/components/ui/overlay";
import type { ReactNode } from "react";
import { OtherSessionsControl } from "./other-sessions-control";

export function SecurityCard({
  mfaEnabled,
  mfaHref,
  sessionVerified,
  authenticators,
}: {
  mfaEnabled: boolean;
  mfaHref: string;
  sessionVerified: boolean;
  authenticators?: ReactNode;
}) {
  const t = useTranslations("profile");
  const ta = useTranslations("auth");
  const tc = useTranslations("common");
  const ts = useTranslations("profileAllSessions");
  const lp = useLocalePath();
  const { run, pending } = useAction();
  const [fieldErrors, setFieldErrors] = useState<ReturnType<typeof passwordFieldErrorKeys>>({});
  return (
    <Card>
      <CardHeader title={t("security")} />
      <CardBody className="space-y-6">
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            setFieldErrors({});
            void run(
              async () => {
                const r = await changePassword({
                  current: f.get("current"),
                  password: f.get("password"),
                  confirm: f.get("confirm"),
                });
                if (r.ok) return r;
                setFieldErrors(passwordFieldErrorKeys(r.fieldErrors));
                return { ...r, error: ta(passwordErrorKey(r.code)) };
              },
              { onSuccess: () => form.reset(), successMessage: ta("passwordUpdated") },
            );
          }}
        >
          <p className="text-sm font-medium sm:col-span-2">{t("changePassword")}</p>
          <FormField
            label={ta("currentPassword")}
            error={fieldErrors.current && ta(fieldErrors.current)}
            className="sm:col-span-2"
            required
          >
            <PasswordInput name="current" autoComplete="current-password" />
          </FormField>
          <FormField
            label={ta("newPassword")}
            hint={ta("passwordRules")}
            error={fieldErrors.password && ta(fieldErrors.password)}
            required
          >
            <PasswordInput name="password" autoComplete="new-password" />
          </FormField>
          <FormField label={ta("confirmPassword")} error={fieldErrors.confirm && ta(fieldErrors.confirm)} required>
            <PasswordInput name="confirm" autoComplete="new-password" />
          </FormField>
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline" loading={pending}>
              {t("changePassword")}
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <p className="text-sm font-medium">{t("mfa")}</p>
            <Badge tone={mfaEnabled ? "green" : "slate"}>{mfaEnabled ? t("mfaEnabled") : t("mfaDisabled")}</Badge>
          </div>
          {!mfaEnabled ? (
            <a href={lp(mfaHref)} className={buttonClass("outline")}>
              {t("setupMfa")}
            </a>
          ) : null}
        </div>
        {authenticators}
        <OtherSessionsControl verified={sessionVerified} mfaHref={mfaHref} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <p className="text-sm font-medium">{t("signOutEverywhere")}</p>
            <p className="text-xs text-muted">{t("signOutEverywhereHint")}</p>
          </div>
          <ConfirmDialog
            title={t("signOutEverywhere")}
            body={ts("confirmBody")}
            confirmLabel={ts("confirm")}
            cancelLabel={tc("cancel")}
            destructive
            trigger={
              <Button variant="danger-outline" disabled={pending}>
                {t("signOutEverywhere")}
              </Button>
            }
            onConfirm={() =>
              run(() => signOutAllSessions(true), {
                onSuccess: () => window.location.assign(lp("/login")),
                refresh: false,
              })
            }
          >
            <p className="text-sm text-muted">{ts("expiry")}</p>
          </ConfirmDialog>
        </div>
      </CardBody>
    </Card>
  );
}
