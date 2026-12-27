"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { endAccountSession } from "./account-session-actions";

export function EndSessionButton({ session, label }: { session: string; label: string }) {
  const t = useTranslations("accountSessions");
  const tc = useTranslations("common");
  const { run } = useAction();
  return (
    <ConfirmDialog
      title={t("endTitle")}
      body={t("endBody", { device: label })}
      confirmLabel={t("end")}
      cancelLabel={tc("cancel")}
      destructive
      trigger={
        <Button size="sm" variant="danger-outline" aria-label={t("end") + ": " + label}>
          {t("end")}
        </Button>
      }
      onConfirm={() => run(() => endAccountSession({ session }), { successMessage: t("ended") })}
    />
  );
}
