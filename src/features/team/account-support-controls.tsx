"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { TwoFactorResetControl } from "./two-factor-reset-control";
import { endEmployeeSessions, sendEmployeePasswordReset } from "./account-support-actions";

export function AccountSupportControls({ member, canEndSessions }: { member: string; canEndSessions: boolean }) {
  const t = useTranslations("employeeAccount");
  const tc = useTranslations("common");
  const { run } = useAction();
  const errors: Record<string, string> = {
    forbidden: t("forbidden"),
    rate_limited: t("rateLimited"),
    email_failed: t("emailFailed"),
    shared: t("sharedAccount"),
  };
  const act = (fn: typeof sendEmployeePasswordReset, successMessage: string) =>
    run(
      async () => {
        const r = await fn({ member });
        return r.ok ? r : { ...r, error: errors[r.code ?? ""] ?? t("failed") };
      },
      { successMessage },
    );
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog
        title={t("resetTitle")}
        body={t("resetBody")}
        confirmLabel={t("reset")}
        cancelLabel={tc("cancel")}
        trigger={
          <Button size="sm" variant="outline">
            {t("reset")}
          </Button>
        }
        onConfirm={() => act(sendEmployeePasswordReset, t("resetRequested"))}
      />
      {canEndSessions ? <TwoFactorResetControl member={member} /> : null}
      {canEndSessions ? (
        <ConfirmDialog
          title={t("endTitle")}
          body={t("endBody")}
          confirmLabel={t("end")}
          cancelLabel={tc("cancel")}
          destructive
          trigger={
            <Button size="sm" variant="danger-outline">
              {t("end")}
            </Button>
          }
          onConfirm={() => act(endEmployeeSessions, t("ended"))}
        />
      ) : null}
    </div>
  );
}
