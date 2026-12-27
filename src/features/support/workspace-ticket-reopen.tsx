"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { reopenWorkspaceTicket } from "./workspace-ticket-actions";
export function WorkspaceTicketReopen({
  organization,
  ticket,
  expected,
  locale,
}: {
  organization: string;
  ticket: string;
  expected: string;
  locale: string;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const title = t("Reopen ticket", "إعادة فتح التذكرة");
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-sm text-muted">
        {t("Reopen this ticket to continue the conversation.", "أعد فتح هذه التذكرة لمتابعة المحادثة.")}
      </p>
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="sm">
            {title}
          </Button>
        }
        title={t("Reopen this ticket?", "هل تريد إعادة فتح هذه التذكرة؟")}
        body={t(
          "This moves the ticket back to Open. It does not send a reply.",
          "ينقل هذا الإجراء التذكرة إلى حالة مفتوحة دون إرسال رد.",
        )}
        confirmLabel={title}
        cancelLabel={t("Go back", "رجوع")}
        onConfirm={async () => {
          const result = await reopenWorkspaceTicket({ organization, ticket, expected }).catch(
            () => "unavailable" as const,
          );
          if (result === "reopened") {
            router.refresh();
            return true;
          }
          setNotice(
            result === "conflict"
              ? t(
                  "The ticket changed. Refresh and review its current status.",
                  "تغيّرت التذكرة. حدّث الصفحة وراجع حالتها الحالية.",
                )
              : t("The ticket could not be reopened.", "تعذرت إعادة فتح التذكرة."),
          );
          return true;
        }}
      />
      <p role="status" className={notice ? "text-sm" : "sr-only"}>
        {notice}
      </p>
    </div>
  );
}
