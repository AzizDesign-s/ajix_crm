"use client";

import {
  Check,
  Copy,
  Download,
  FileDown,
  Mail,
  MessageSquareWarning,
  Pencil,
  RotateCcw,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { DropdownMenu, Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import {
  createRevisionAction,
  decideQuotationAction,
  deleteQuotationAction,
  duplicateQuotationAction,
  emailQuotationAction,
  markQuotationSentAction,
  recordQuotationResponseAction,
  submitQuotationAction,
} from "./actions";

type Props = {
  id: string;
  number: string;
  internalStatus: string;
  customerStatus: string;
  approvalRequired: boolean;
  canUpdate: boolean;
  canApprove: boolean;
  canSend: boolean;
  canCreate: boolean;
  isPreparer: boolean;
  contactEmail: string | null;
  organizationName: string;
  emailConfigured: boolean;
};

export function QuotationActions(p: Props) {
  const t = useTranslations("quotations");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  const [decision, setDecision] = useState<"changes_requested" | "rejected" | null>(null);
  const [comment, setComment] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);

  const editable = ["draft", "changes_requested"].includes(p.internalStatus);
  const approved = p.internalStatus === "approved";
  const canRevise =
    p.canUpdate && !editable && p.internalStatus !== "pending_approval" && p.customerStatus !== "accepted";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {editable && p.canUpdate ? (
        <>
          <Link href={`/app/quotations/${p.id}/edit`} className={buttonClass("outline")}>
            <Pencil />
            {tc("edit")}
          </Link>
          <Button
            loading={pending}
            onClick={() =>
              void run(() => submitQuotationAction(p.id), {
                successMessage: p.approvalRequired ? t("internal.pending_approval") : t("internal.approved"),
              })
            }
          >
            <Send />
            {p.approvalRequired ? t("submitForApproval") : t("finalize")}
          </Button>
        </>
      ) : null}

      {p.internalStatus === "pending_approval" && p.canApprove && !p.isPreparer ? (
        <>
          <Button
            className="bg-success hover:bg-success/90"
            loading={pending}
            onClick={() =>
              void run(() => decideQuotationAction(p.id, "approved"), { successMessage: t("internal.approved") })
            }
          >
            <ThumbsUp />
            {t("approve")}
          </Button>
          <Button variant="outline" onClick={() => setDecision("changes_requested")}>
            <MessageSquareWarning />
            {t("requestChanges")}
          </Button>
          <Button variant="danger-outline" onClick={() => setDecision("rejected")}>
            <ThumbsDown />
            {t("reject")}
          </Button>
        </>
      ) : null}

      {approved && p.canSend && ["not_sent", "sent"].includes(p.customerStatus) ? (
        <>
          <Button onClick={() => setEmailOpen(true)}>
            <Mail />
            {t("sendEmail")}
          </Button>
          {p.customerStatus === "not_sent" ? (
            <Button
              variant="outline"
              loading={pending}
              onClick={() => void run(() => markQuotationSentAction(p.id), { successMessage: t("customer.sent") })}
            >
              <Check />
              {t("markSent")}
            </Button>
          ) : null}
        </>
      ) : null}

      {p.customerStatus === "sent" && p.canUpdate ? (
        <>
          <Button
            variant="outline"
            className="text-success"
            loading={pending}
            onClick={() =>
              void run(() => recordQuotationResponseAction(p.id, "accepted"), {
                successMessage: t("customer.accepted"),
              })
            }
          >
            <ThumbsUp />
            {t("recordAccepted")}
          </Button>
          <Button
            variant="outline"
            className="text-danger"
            loading={pending}
            onClick={() =>
              void run(() => recordQuotationResponseAction(p.id, "declined"), {
                successMessage: t("customer.declined"),
              })
            }
          >
            <X />
            {t("recordDeclined")}
          </Button>
        </>
      ) : null}

      {canRevise ? (
        <Button variant="outline" loading={pending} onClick={() => void run(() => createRevisionAction(p.id))}>
          <RotateCcw />
          {t("createRevision")}
        </Button>
      ) : null}

      <DropdownMenu
        trigger={
          <Button variant="outline">
            <FileDown />
            PDF
          </Button>
        }
        items={[
          {
            label: `${t("previewPdf")} (EN)`,
            icon: <FileDown />,
            href: `/api/quotations/${p.id}/pdf?inline=1&locale=en`,
          },
          { label: `${t("downloadPdf")} (EN)`, icon: <Download />, href: `/api/quotations/${p.id}/pdf?locale=en` },
          { label: `${t("downloadPdf")} (العربية)`, icon: <Download />, href: `/api/quotations/${p.id}/pdf?locale=ar` },
          ...(p.canCreate
            ? [
                { type: "separator" as const },
                {
                  label: t("duplicate"),
                  icon: <Copy />,
                  onSelect: () =>
                    void run(() => duplicateQuotationAction(p.id), {
                      onSuccess: (r) => router.push(`/${locale}/app/quotations/${r.id}`),
                    }),
                },
              ]
            : []),
          ...(editable && p.canUpdate && p.internalStatus === "draft"
            ? [
                {
                  label: tc("delete"),
                  icon: <Trash2 />,
                  destructive: true,
                  onSelect: () =>
                    window.confirm(tc("areYouSure")) &&
                    void run(() => deleteQuotationAction(p.id), {
                      onSuccess: () => router.push(`/${locale}/app/quotations`),
                    }),
                },
              ]
            : []),
        ]}
      />

      {p.internalStatus === "pending_approval" && p.isPreparer ? (
        <Alert className="w-full">{t("selfApprovalBlocked")}</Alert>
      ) : null}

      <Modal
        open={Boolean(decision)}
        onOpenChange={(o) => !o && setDecision(null)}
        size="sm"
        title={decision === "rejected" ? t("reject") : t("requestChanges")}
        footer={
          <>
            <Button variant="outline" onClick={() => setDecision(null)}>
              {tc("cancel")}
            </Button>
            <Button
              variant={decision === "rejected" ? "danger" : "primary"}
              disabled={!comment.trim()}
              loading={pending}
              onClick={() =>
                decision &&
                void run(() => decideQuotationAction(p.id, decision, comment), {
                  onSuccess: () => {
                    setDecision(null);
                    setComment("");
                  },
                })
              }
            >
              {tc("confirm")}
            </Button>
          </>
        }
      >
        <FormField label={tc("comment")} required>
          <Textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} />
        </FormField>
      </Modal>

      <EmailDialog open={emailOpen} onOpenChange={setEmailOpen} {...p} />
    </div>
  );
}

function EmailDialog({
  open,
  onOpenChange,
  id,
  number,
  contactEmail,
  organizationName,
  emailConfigured,
}: Props & { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("quotations");
  const tc = useTranslations("common");
  const tcom = useTranslations("communication");
  const { run, pending } = useAction();
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("sendEmail")}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="quote-email" loading={pending} disabled={!emailConfigured}>
            <Send />
            {tc("send")}
          </Button>
        </>
      }
    >
      {!emailConfigured ? (
        <Alert tone="warning" className="mb-4">
          {tcom("emailNotConfigured")}
        </Alert>
      ) : null}
      <form
        id="quote-email"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(
            () =>
              emailQuotationAction(id, {
                to: f.get("to"),
                subject: f.get("subject"),
                message: f.get("message"),
                locale: f.get("locale"),
              }),
            { onSuccess: () => onOpenChange(false) },
          );
        }}
      >
        <FormField label={tcom("to")} required>
          <Input name="to" type="email" defaultValue={contactEmail ?? ""} dir="ltr" />
        </FormField>
        <FormField label={tcom("subject")} required>
          <Input name="subject" defaultValue={`${t("title")} ${number} — ${organizationName}`} />
        </FormField>
        <FormField label={tcom("body")}>
          <Textarea
            name="message"
            rows={5}
            defaultValue={
              "Dear {{full_name}},\n\nPlease find attached our quotation.\n\nBest regards,\n{{sender_name}}"
            }
          />
        </FormField>
        <FormField label="PDF">
          <Select
            name="locale"
            defaultValue="en"
            options={[
              { value: "en", label: "English" },
              { value: "ar", label: "العربية" },
            ]}
          />
        </FormField>
      </form>
    </Modal>
  );
}
