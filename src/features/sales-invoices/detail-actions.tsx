"use client";

import { Ban, Banknote, Pencil, ReceiptText, Send, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/errors";
import {
  deleteSalesInvoiceDraftAction,
  invoiceQuotationAction,
  issueSalesInvoiceAction,
  recordSalesPaymentAction,
  removeSalesPaymentAction,
  voidSalesInvoiceAction,
} from "./actions";
import { paymentMethods } from "./model";

export function SalesInvoiceActions({
  id,
  status,
  rights,
  balance,
  balanceLabel,
  today,
  paid,
}: {
  id: string;
  status: string;
  rights: { edit: boolean; issue: boolean; pay: boolean; correct: boolean };
  balance: string;
  balanceLabel: string;
  today: string;
  /** Money is recorded, so the invoice cannot be cancelled yet. */
  paid: boolean;
}) {
  const t = useTranslations("salesInvoices");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  return (
    <div className="contents">
      {rights.edit ? (
        <>
          <ConfirmDialog
            trigger={
              <Button variant="outline" loading={pending}>
                <Trash2 aria-hidden />
                {t("deleteDraft")}
              </Button>
            }
            destructive
            title={t("deleteDraft")}
            body={t("deleteDraftBody")}
            confirmLabel={t("deleteDraft")}
            cancelLabel={tc("cancel")}
            onConfirm={() =>
              run(() => deleteSalesInvoiceDraftAction(id), {
                successMessage: t("draftDeleted"),
                refresh: false,
                onSuccess: () => router.push(`/${locale}/app/invoices`),
              })
            }
          />
          <Link href={`/app/invoices/${id}/edit`} className={buttonClass("outline")}>
            <Pencil aria-hidden />
            {tc("edit")}
          </Link>
        </>
      ) : null}
      {rights.issue ? (
        <ConfirmDialog
          trigger={
            <Button loading={pending}>
              <Send aria-hidden />
              {t("issue")}
            </Button>
          }
          title={t("issue")}
          body={t("issueBody")}
          confirmLabel={t("issue")}
          cancelLabel={tc("cancel")}
          onConfirm={() => run(() => issueSalesInvoiceAction(id), { successMessage: t("issuedDone") })}
        />
      ) : null}
      {rights.correct && !paid && status !== "draft" ? (
        <ReasonDialog
          title={t("cancelInvoice")}
          body={t("cancelInvoiceBody")}
          done={t("cancelledDone")}
          call={(reason) => voidSalesInvoiceAction(id, reason)}
          trigger={
            <Button variant="outline">
              <Ban aria-hidden />
              {t("cancelInvoice")}
            </Button>
          }
        />
      ) : null}
      {rights.pay ? <PaymentDialog id={id} balance={balance} balanceLabel={balanceLabel} today={today} /> : null}
    </div>
  );
}

function PaymentDialog({
  id,
  balance,
  balanceLabel,
  today,
}: {
  id: string;
  balance: string;
  balanceLabel: string;
  today: string;
}) {
  const t = useTranslations("salesInvoices");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  // One key for each opening of the form, so a repeated click is recorded once.
  const [request, setRequest] = useState("");
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (next) setRequest(crypto.randomUUID());
        setOpen(next);
      }}
      title={t("recordPayment")}
      description={t("recordPaymentBody", { balance: balanceLabel })}
      trigger={
        <Button>
          <Banknote aria-hidden />
          {t("recordPayment")}
        </Button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="sales-payment" loading={pending}>
            {t("savePayment")}
          </Button>
        </>
      }
    >
      <form
        id="sales-payment"
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const input = { ...Object.fromEntries(new FormData(event.currentTarget)), request_id: request };
          void run(() => recordSalesPaymentAction(id, input), {
            successMessage: t("paymentSaved"),
            onSuccess: () => setOpen(false),
          });
        }}
      >
        <FormField label={t("amount")} required>
          <Input
            name="amount"
            type="number"
            min="0.01"
            max={balance}
            step="0.01"
            required
            defaultValue={balance}
            className="tabular"
          />
        </FormField>
        <FormField label={t("paidOn")} required>
          <DateInput name="paid_on" defaultValue={today} max={today} required />
        </FormField>
        <FormField label={t("method")} required>
          <Select
            name="method"
            defaultValue="bank_transfer"
            options={paymentMethods.map((method) => ({ value: method, label: t(`methods.${method}`) }))}
          />
        </FormField>
        <FormField label={t("reference")} hint={t("referenceHint")}>
          <Input name="reference" maxLength={120} />
        </FormField>
        <FormField label={tc("notes")} className="sm:col-span-2">
          <Textarea name="notes" rows={2} maxLength={500} />
        </FormField>
      </form>
    </Modal>
  );
}

function ReasonDialog({
  title,
  body,
  done,
  call,
  trigger,
}: {
  title: string;
  body: string;
  done: string;
  call: (reason: string) => Promise<ActionResult<undefined>>;
  trigger: React.ReactNode;
}) {
  const t = useTranslations("salesInvoices");
  const tc = useTranslations("common");
  const { run } = useAction();
  const [reason, setReason] = useState("");
  return (
    <ConfirmDialog
      trigger={trigger}
      destructive
      title={title}
      body={body}
      confirmLabel={title}
      cancelLabel={tc("back")}
      onConfirm={() => run(() => call(reason), { successMessage: done })}
    >
      <FormField label={t("reason")} required>
        <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
    </ConfirmDialog>
  );
}

export function RemovePayment({ id, label }: { id: string; label: string }) {
  const t = useTranslations("salesInvoices");
  return (
    <ReasonDialog
      title={t("removePayment")}
      body={t("removePaymentBody", { amount: label })}
      done={t("paymentRemoved")}
      call={(reason) => removeSalesPaymentAction(id, reason)}
      trigger={
        <Button size="icon-sm" variant="ghost" aria-label={`${t("removePayment")}: ${label}`}>
          <Trash2 aria-hidden />
        </Button>
      }
    />
  );
}

/** Starts an invoice from an accepted quotation and opens the draft. */
export function InvoiceQuotationButton({ quotation }: { quotation: string }) {
  const t = useTranslations("salesInvoices");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="outline"
      loading={pending}
      onClick={() =>
        void run(() => invoiceQuotationAction(quotation), {
          successMessage: t("draftCreated"),
          refresh: false,
          onSuccess: (data) => router.push(`/${locale}/app/invoices/${data.id}`),
        })
      }
    >
      <ReceiptText aria-hidden />
      {t("createFromQuotation")}
    </Button>
  );
}
