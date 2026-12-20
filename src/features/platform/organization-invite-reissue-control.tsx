"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { reissuePendingOrganizationInvite } from "./organization-invite-reissue-action";

export function OrganizationInviteReissueControl({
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
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState("");
  const c =
    locale === "ar"
      ? {
          reissue: "استبدال رابط الدعوة",
          confirm: "هل تريد استبدال رابط الدعوة؟",
          body: "سيتوقف الرابط القديم. لن نرسل رسالة؛ انسخ الرابط الجديد وشاركه بنفسك.",
          cancel: "إلغاء",
          copy: "نسخ الرابط",
          done: "تم",
          label: "رابط الدعوة الجديد",
          help: "لم تُرسل الدعوة. انسخ هذا الرابط الآن؛ لن يظهر مرة أخرى بعد إغلاقه.",
          copied: "تم النسخ.",
          copyFailed: "تعذّر النسخ تلقائيًا. انسخ الرابط يدويًا.",
          denied: "يلزم التحقق بخطوتين وإذن إدارة المؤسسات.",
          failed: "تعذّر استبدال الدعوة.",
          stale: "لم تعد هذه الدعوة مؤهلة للاستبدال. حدّث القائمة.",
        }
      : {
          reissue: "Replace invite link",
          confirm: "Replace this invitation link?",
          body: "The old link will stop working. No message will be sent; copy and share the new link yourself.",
          cancel: "Cancel",
          copy: "Copy link",
          done: "Done",
          label: "New invitation link",
          help: "Not sent. Copy the link now; it won't be shown again after you close it.",
          copied: "Link copied.",
          copyFailed: "Couldn't copy automatically. Select and copy the link manually.",
          denied: "Two-step verification and organization management access are required.",
          failed: "Couldn't replace the invitation.",
          stale: "This invitation is no longer eligible for replacement. Refresh the list.",
        };
  if (link)
    return (
      <div className="space-y-2 rounded-md border border-border p-3">
        <p className="text-xs text-muted">{c.help}</p>
        <Input readOnly dir="ltr" value={link} aria-label={c.label} onFocus={(e) => e.currentTarget.select()} />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setNotice(c.copied);
              } catch {
                setNotice(c.copyFailed);
              }
            }}
          >
            {c.copy}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setLink("");
              setNotice("");
              router.refresh();
            }}
          >
            {c.done}
          </Button>
        </div>
        <p role="status" className="text-xs text-muted">
          {notice}
        </p>
      </div>
    );
  return (
    <ConfirmDialog
      trigger={
        <Button type="button" variant="outline" size="sm">
          {c.reissue}
        </Button>
      }
      title={c.confirm}
      body={
        <>
          {c.body} <bdi dir="ltr">{recipient}</bdi>
        </>
      }
      confirmLabel={c.reissue}
      cancelLabel={c.cancel}
      onConfirm={async () => {
        setError("");
        const result = await reissuePendingOrganizationInvite(org, invite, locale).catch(
          () => ({ state: "failed" }) as const,
        );
        if (result.state !== "reissued") {
          setError(c[result.state]);
          return false;
        }
        setLink(result.link);
        return true;
      }}
    >
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
