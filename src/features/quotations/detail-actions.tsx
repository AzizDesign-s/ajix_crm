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
import { useRef, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog, DropdownMenu, Modal } from "@/components/ui/overlay";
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

import { expireQuotationVersionAction } from "./expiry-action";

import { quotationPdfHref } from "./pdf-model";
import { QuotationCustomerLinkControl } from "./customer-link-control";
import { SubmissionStatusPanel } from "@/features/communication/submission-status-panel";

type Props = {
  id: string;
  number: string;
  internalStatus: string;
  customerStatus: string;
  versionId: string;
  versionLocked: boolean;
  validityPassed: boolean;
  validityKnown: boolean;
  hasRevisionRequest: boolean;
  approvalRequired: boolean;
  canUpdate: boolean;
  canEditPricing: boolean;
  canApprove: boolean;
  canSend: boolean;
  canCreate: boolean;
  isPreparer: boolean;
  contactEmail: string | null;
  hasLinkedContact: boolean;
  organizationName: string;
  workspaceId: string;
  timezone: string;
  emailConfigured: boolean;
};

export function QuotationActions(p: Props) {
  const t = useTranslations("quotations");
  const tc = useTranslations("common");
  const confirmText = useTranslations("confirmActions");
  const discountApproval = useTranslations("quotationDiscountApproval");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  const [decision, setDecision] = useState<"changes_requested" | "rejected" | null>(null);
  const [comment, setComment] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const duplicate = useTranslations("quotationDraftCopy");
  const [expireOpen, setExpireOpen] = useState(false);
  const expiry = useTranslations("quotationExpiry");
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const responses = useTranslations("quotationResponseRecording");

  const editable = ["draft", "changes_requested"].includes(p.internalStatus);
  const approved = p.internalStatus === "approved";
  const canRevise =
    p.canEditPricing &&
    p.canUpdate &&
    !editable &&
    p.internalStatus !== "pending_approval" &&
    p.customerStatus !== "accepted";

  return (
    <div className="contents">
      {editable && p.canUpdate ? (
        <>
          {p.canEditPricing ? (
            <Link href={`/app/quotations/${p.id}/edit`} className={buttonClass("outline")}>
              <Pencil />
              {tc("edit")}
            </Link>
          ) : null}
          <Button
            loading={pending}
            onClick={() =>
              void run(() => submitQuotationAction(p.id), {
                successMessage: tc("saved"),
              })
            }
          >
            <Send />
            {p.approvalRequired ? t("submitForApproval") : discountApproval("submit")}
          </Button>
        </>
      ) : null}

      {p.internalStatus === "pending_approval" && p.canApprove && !p.isPreparer ? (
        <>
          <ConfirmDialog
            trigger={
              <Button className="bg-success hover:bg-success/90" loading={pending}>
                <ThumbsUp />
                {t("approve")}
              </Button>
            }
            title={t("approveTitle")}
            body={t("approveBody")}
            confirmLabel={t("approve")}
            cancelLabel={tc("cancel")}
            onConfirm={() =>
              run(() => decideQuotationAction(p.id, "approved"), { successMessage: t("internal.approved") })
            }
          />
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
          {p.versionLocked && !p.validityPassed && !p.hasRevisionRequest ? (
            <Button onClick={() => setEmailOpen(true)}>
              <Mail />
              {t("sendEmail")}
            </Button>
          ) : null}
          {p.customerStatus === "not_sent" ? (
            <ConfirmDialog
              trigger={
                <Button variant="outline" loading={pending}>
                  <Check />
                  {t("markSent")}
                </Button>
              }
              title={t("confirm.sentTitle")}
              body={t("confirm.sentBody", { number: p.number })}
              confirmLabel={t("markSent")}
              cancelLabel={tc("cancel")}
              onConfirm={() => run(() => markQuotationSentAction(p.id), { successMessage: t("customer.sent") })}
            />
          ) : null}
        </>
      ) : null}

      {approved && p.versionLocked && p.customerStatus === "sent" && p.canUpdate ? (
        <>
          <ConfirmDialog
            trigger={
              <Button variant="outline" className="text-success" loading={pending}>
                <ThumbsUp />
                {t("recordAccepted")}
              </Button>
            }
            title={t("confirm.acceptedTitle")}
            body={t("confirm.acceptedBody", { number: p.number })}
            confirmLabel={t("recordAccepted")}
            cancelLabel={tc("cancel")}
            onConfirm={() =>
              run(() => recordQuotationResponseAction(p.id, p.versionId, "accepted"), {
                successMessage: t("customer.accepted"),
              })
            }
          />
          <ConfirmDialog
            trigger={
              <Button variant="outline" className="text-danger" loading={pending}>
                <X />
                {t("recordDeclined")}
              </Button>
            }
            title={t("confirm.declinedTitle")}
            body={t("confirm.declinedBody", { number: p.number })}
            confirmLabel={t("recordDeclined")}
            cancelLabel={tc("cancel")}
            onConfirm={() =>
              run(() => recordQuotationResponseAction(p.id, p.versionId, "declined"), {
                successMessage: t("customer.declined"),
              })
            }
          />
          {!p.hasRevisionRequest ? (
            <Button variant="outline" onClick={() => setRevisionOpen(true)}>
              <MessageSquareWarning />
              {responses("record")}
            </Button>
          ) : null}
        </>
      ) : null}

      {approved && p.versionLocked && p.customerStatus === "sent" && p.validityPassed && p.canUpdate ? (
        <Button variant="outline" onClick={() => setExpireOpen(true)}>
          {expiry("label")}
        </Button>
      ) : null}
      <Modal
        open={expireOpen}
        onOpenChange={setExpireOpen}
        title={expiry("label")}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setExpireOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                void run(() => expireQuotationVersionAction(p.id, p.versionId), {
                  successMessage: expiry("done"),
                  onSuccess: () => setExpireOpen(false),
                })
              }
            >
              {tc("confirm")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{expiry("description")}</p>
      </Modal>

      {approved && p.versionLocked && p.customerStatus === "sent" && p.canSend ? (
        <QuotationCustomerLinkControl
          quote={p.id}
          version={p.versionId}
          canIssue={p.validityKnown && !p.validityPassed}
        />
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
            href: quotationPdfHref(p.id, p.versionId, "en", true),
            newTab: true,
          },
          {
            label: `${t("previewPdf")} (العربية)`,
            icon: <FileDown />,
            href: quotationPdfHref(p.id, p.versionId, "ar", true),
            newTab: true,
          },
          { label: `${t("downloadPdf")} (EN)`, icon: <Download />, href: quotationPdfHref(p.id, p.versionId, "en") },
          {
            label: `${t("downloadPdf")} (العربية)`,
            icon: <Download />,
            href: quotationPdfHref(p.id, p.versionId, "ar"),
          },
          ...(p.canCreate
            ? [
                { type: "separator" as const },
                {
                  label: duplicate("title"),
                  icon: <Copy />,
                  onSelect: () => setDuplicateOpen(true),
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
                    window.confirm(`${tc("areYouSure")} ${confirmText("record.body")}`) &&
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

      <Modal
        open={revisionOpen}
        onOpenChange={setRevisionOpen}
        title={responses("record")}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRevisionOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                void run(() => recordQuotationResponseAction(p.id, p.versionId, "revision_requested", revisionNote), {
                  successMessage: responses("recorded"),
                  onSuccess: () => {
                    setRevisionOpen(false);
                    setRevisionNote("");
                  },
                })
              }
            >
              {tc("confirm")}
            </Button>
          </>
        }
      >
        <p className="mb-4 text-sm text-muted">{responses("description")}</p>
        <FormField label={responses("notes")}>
          <Textarea maxLength={2000} rows={4} value={revisionNote} onChange={(e) => setRevisionNote(e.target.value)} />
        </FormField>
      </Modal>
      <Modal
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        size="sm"
        title={duplicate("title")}
        footer={
          <>
            <Button variant="outline" onClick={() => setDuplicateOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              disabled={pending}
              onClick={() =>
                void run(() => duplicateQuotationAction(p.id, p.versionId), {
                  onSuccess: (r) => {
                    setDuplicateOpen(false);
                    router.push(`/${locale}/app/quotations/${r.id}`);
                  },
                })
              }
            >
              {duplicate("title")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{duplicate("description")}</p>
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
  hasLinkedContact,
  versionId,
  organizationName,
  workspaceId,
  timezone,
  emailConfigured,
}: Props & { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("quotations");
  const tc = useTranslations("common");
  const tcom = useTranslations("communication");
  const { run, pending } = useAction();
  const submission = useRef<{ draft: string; id: string } | null>(null);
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
          <Button
            type="submit"
            form="quote-email"
            loading={pending}
            disabled={!emailConfigured || (hasLinkedContact && !contactEmail)}
          >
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
          const payload = {
            to: f.get("to"),
            subject: f.get("subject"),
            message: f.get("message"),
            locale: f.get("locale"),
            versionId,
            manual: !hasLinkedContact && f.get("confirmManual") === "on",
          };
          const fingerprint = JSON.stringify(payload);
          if (submission.current?.draft !== fingerprint)
            submission.current = { draft: fingerprint, id: crypto.randomUUID() };
          const requestId = submission.current.id;
          void run(() => emailQuotationAction(id, { ...payload, request_id: requestId }), {
            successMessage: tcom("providerAccepted"),
            onSuccess: () => {
              submission.current = null;
              onOpenChange(false);
            },
          });
        }}
      >
        <FormField
          label={tcom("to")}
          hint={hasLinkedContact ? t("emailLinkedRecipient") : t("emailUnlinkedRecipient")}
          required
        >
          <Input name="to" type="email" defaultValue={contactEmail ?? ""} readOnly={hasLinkedContact} dir="ltr" />
        </FormField>
        {hasLinkedContact && !contactEmail ? <Alert tone="warning">{t("emailRecipientUnavailable")}</Alert> : null}
        {!hasLinkedContact ? (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="confirmManual" className="mt-1" required />
            <span>{t("emailConfirmManual")}</span>
          </label>
        ) : null}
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
      <SubmissionStatusPanel
        key={workspaceId + ":" + id + ":" + versionId + ":" + (contactEmail ?? "")}
        scope="quotation"
        workspaceId={workspaceId}
        timezone={timezone}
        quoteId={id}
        versionId={versionId}
        linkedAddress={contactEmail}
        manual={!hasLinkedContact}
      />
    </Modal>
  );
}
