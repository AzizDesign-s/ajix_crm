"use client";

import { useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { useLocalePath } from "@/hooks/use-locale-path";
import { changePassword, signOutAllSessions } from "./actions";

export function SecurityCard({ mfaEnabled, mfaHref }: { mfaEnabled: boolean; mfaHref: string }) {
  const t = useTranslations("profile");
  const ta = useTranslations("auth");
  const tc = useTranslations("common");
  const lp = useLocalePath();
  const { run, pending } = useAction();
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
            void run(() => changePassword({ password: f.get("password"), confirm: f.get("confirm") }), {
              onSuccess: () => form.reset(),
            });
          }}
        >
          <p className="text-sm font-medium sm:col-span-2">{t("changePassword")}</p>
          <FormField label={ta("newPassword")} required>
            <PasswordInput name="password" autoComplete="new-password" />
          </FormField>
          <FormField label={ta("confirmPassword")} required>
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <p className="text-sm font-medium">{t("signOutEverywhere")}</p>
            <p className="text-xs text-muted">{t("signOutEverywhereHint")}</p>
          </div>
          <Button
            variant="danger-outline"
            loading={pending}
            onClick={() =>
              window.confirm(tc("areYouSure")) &&
              void run(() => signOutAllSessions(), {
                onSuccess: () => window.location.assign(lp("/login")),
                refresh: false,
              })
            }
          >
            {t("signOutEverywhere")}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
