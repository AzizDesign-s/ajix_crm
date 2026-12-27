"use client";

import { useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { useLocalePath } from "@/hooks/use-locale-path";
import { signOutOtherSessions } from "./sign-out-other-sessions";

export function OtherSessionsControl({ verified, mfaHref }: { verified: boolean; mfaHref: string }) {
  const t = useTranslations("profileOtherSessions");
  const tc = useTranslations("common");
  const { run } = useAction();
  const lp = useLocalePath();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("title")}</p>
        <p className="text-xs text-muted">{t("hint")}</p>
      </div>
      {!verified ? (
        <a href={lp(mfaHref)} className={buttonClass("outline", "sm")}>
          {t("verifyButton")}
        </a>
      ) : (
        <ConfirmDialog
          title={t("title")}
          body={t("confirmBody")}
          confirmLabel={t("confirm")}
          cancelLabel={tc("cancel")}
          destructive
          trigger={<Button variant="danger-outline">{t("title")}</Button>}
          onConfirm={() => run(() => signOutOtherSessions(true), { refresh: false })}
        >
          <p className="text-sm text-muted">{t("expiry")}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
