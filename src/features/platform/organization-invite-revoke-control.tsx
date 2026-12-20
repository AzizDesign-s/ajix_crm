"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { revokePendingOrganizationInvite } from "./organization-invite-revoke-action";

export function OrganizationInviteRevokeControl({
  org,
  invite,
  locale,
  recipient,
}: {
  org: string;
  invite: string;
  locale: string;
  recipient: string;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);
  const c =
    locale === "ar"
      ? {
          revoke: "إلغاء الدعوة",
          cancel: "رجوع",
          confirm: "هل تريد إلغاء هذه الدعوة؟",
          body: "لن يعمل رابط الدعوة بعد الإلغاء. لن يتم إرسال أي رسالة.",
          failed: "تعذّر إلغاء الدعوة.",
          stale: "لم تعد هذه الدعوة معلّقة. حدّث الصفحة لمراجعة القائمة.",
          denied: "يلزم التحقق بخطوتين وإذن إدارة المؤسسات.",
          done: "تم إلغاء الدعوة.",
        }
      : {
          revoke: "Revoke invitation",
          cancel: "Cancel",
          confirm: "Revoke this invitation?",
          body: "The invite link will stop working. No message will be sent.",
          failed: "Couldn't revoke the invitation.",
          stale: "This invitation is no longer pending. Refresh to review the list.",
          denied: "Two-step verification and organization management access are required.",
          done: "Invitation revoked.",
        };

  return (
    <>
      {done ? (
        <p role="status" className="text-xs text-success">
          {c.done}
        </p>
      ) : (
        <ConfirmDialog
          trigger={
            <Button size="sm" type="button" variant="outline">
              {c.revoke}
            </Button>
          }
          title={c.confirm}
          body={
            <>
              {c.body} <bdi dir="ltr">{recipient}</bdi>
            </>
          }
          confirmLabel={c.revoke}
          cancelLabel={c.cancel}
          destructive
          onConfirm={async () => {
            setNotice("");
            const result = await revokePendingOrganizationInvite(org, invite).catch(() => "failed" as const);
            if (result !== "revoked") {
              setNotice(c[result]);
              return false;
            }
            setDone(true);
            router.refresh();
            return true;
          }}
        >
          {notice ? (
            <p role="alert" className="text-sm text-danger">
              {notice}
            </p>
          ) : null}
        </ConfirmDialog>
      )}
    </>
  );
}
