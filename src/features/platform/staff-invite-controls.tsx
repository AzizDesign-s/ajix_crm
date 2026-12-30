"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { InviteLinkNotice } from "./components";
import { cancelStaffInvite, resendStaffInvite } from "./staff-invite-actions";

/** Send a pending staff invitation again with a fresh link, or cancel it. */
export function StaffInviteControls({ invite, email }: { invite: string; email: string }) {
  const t = useTranslations("staffInvites");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  return (
    <div className="flex w-full flex-wrap gap-2">
      {result ? (
        <div className="w-full">
          <InviteLinkNotice link={result.link} emailed={result.emailed} />
        </div>
      ) : (
        <Button
          size="sm"
          variant="outline"
          loading={pending}
          aria-label={t("resendTo", { email })}
          onClick={() =>
            void run(() => resendStaffInvite(invite), {
              refresh: false,
              onSuccess: (data) => setResult({ link: data.inviteLink, emailed: data.emailed }),
            })
          }
        >
          {t("resend")}
        </Button>
      )}
      {result ? null : (
        <ConfirmDialog
          trigger={
            <Button size="sm" variant="ghost" aria-label={t("cancelTo", { email })}>
              {t("cancel")}
            </Button>
          }
          title={t("cancelTitle")}
          body={
            <>
              {t("cancelBody")} <bdi dir="ltr">{email}</bdi>
            </>
          }
          confirmLabel={t("cancel")}
          cancelLabel={tc("back")}
          destructive
          onConfirm={() => run(() => cancelStaffInvite(invite))}
        />
      )}
    </div>
  );
}
