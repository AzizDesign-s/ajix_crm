"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { formatCurrency, formatDate, isoDatePlusDays } from "@/lib/utils";
import { addCredit, recordPayment, setInvoiceStatus } from "./actions";
import { invoiceReviewCopy } from "./invoice-review-copy";
import { operationsCopy } from "./operations-copy";

type Action = "pay" | "credit" | "void";
const methods = ["bank_transfer", "card", "cash", "cheque", "other"] as const;
const blank = () => ({ amount: "", method: "bank_transfer", reference: "", paid_on: isoDatePlusDays(0), reason: "" });

export function InvoiceActions({
  invoiceId,
  status,
  balance,
  currency,
  total,
  paid,
  organization,
  invoiceNumber,
  issueDate,
  dueDate,
}: {
  invoiceId: string;
  status: string;
  balance: number;
  currency: string;
  total: number;
  paid: number;
  organization: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
}) {
  const locale = useLocale(),
    c = operationsCopy(locale),
    t = useTranslations("admin"),
    tc = useTranslations("common");
  const review = invoiceReviewCopy(locale);
  const { run, pending } = useAction();
  const [open, setOpen] = useState<Action | null>(null),
    [f, setF] = useState(blank),
    [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => {
    setF((prev) => ({ ...prev, [k]: v }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[k];
      return next;
    });
  };
  const choose = (action: Action) => {
    setErrors({});
    // The usual payment is the whole balance, so start with it.
    setF({ ...blank(), amount: action === "pay" ? balance.toFixed(2) : "" });
    setOpen(action);
  };
  const canPay = ["issued", "partially_paid", "overdue"].includes(status) && balance > 0;
  const canVoid = status !== "void" && status !== "paid" && paid === 0;
  const title = open === "pay" ? t("recordPayment") : open === "credit" ? t("addCredit") : t("void");
  const help = open === "pay" ? c.paymentHelp : open === "credit" ? c.creditHelp : c.voidHelp;
  const money = (n: number) => formatCurrency(n, currency, locale);
  const submit = () => {
    if (!open) return;
    const invalid: Record<string, string> = {};
    const amount = Number(f.amount);
    if (open !== "void" && (!/^\d{1,12}(\.\d{1,2})?$/.test(f.amount) || amount <= 0 || amount > balance))
      invalid.amount = c.amountError;
    if (open !== "pay" && f.reason.trim().length < (open === "credit" ? 3 : 1)) invalid.reason = c.reasonError;
    if (open === "pay" && (!f.paid_on || f.paid_on > isoDatePlusDays(0))) invalid.paid_on = c.fixFields;
    if (Object.keys(invalid).length) {
      setErrors(invalid);
      return;
    }
    const done = { onSuccess: () => setOpen(null) };
    if (open === "pay") void run(() => recordPayment(invoiceId, f), done);
    else if (open === "credit") void run(() => addCredit(invoiceId, amount, f.reason), done);
    else void run(() => setInvoiceStatus(invoiceId, "void", f.reason), done);
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {status === "draft" ? (
          <ConfirmDialog
            trigger={
              <Button size="sm" disabled={pending}>
                {c.issueInvoice}
              </Button>
            }
            title={c.issueInvoice + " · " + invoiceNumber}
            body={review.issueLocal}
            confirmLabel={t("issue")}
            cancelLabel={tc("cancel")}
            onConfirm={() => run(() => setInvoiceStatus(invoiceId, "issue"))}
          >
            <dl aria-label={review.review} className="grid grid-cols-2 gap-2 text-sm">
              {[
                [review.org, organization],
                [review.issueDate, formatDate(issueDate, locale)],
                [review.dueDate, formatDate(dueDate, locale)],
                [review.currency, currency],
                [review.total, money(total)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-md border border-border p-2">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-medium break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </ConfirmDialog>
        ) : null}
        {canPay ? (
          <>
            <Button size="sm" disabled={pending} onClick={() => choose("pay")}>
              {t("recordPayment")}
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => choose("credit")}>
              {t("addCredit")}
            </Button>
          </>
        ) : null}
        {canVoid ? (
          <Button size="sm" variant="danger-outline" disabled={pending} onClick={() => choose("void")}>
            {t("void")}
          </Button>
        ) : null}
      </div>
      {paid > 0 && status !== "paid" && status !== "void" ? (
        <p className="text-xs text-muted">{c.paidVoidHelp}</p>
      ) : null}
      <Modal
        open={open !== null}
        onOpenChange={(o) => {
          if (!pending && !o) setOpen(null);
        }}
        size="sm"
        title={title + " · " + invoiceNumber}
        description={help}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(null)}>
              {tc("cancel")}
            </Button>
            <Button loading={pending} variant={open === "void" ? "danger" : "primary"} onClick={submit}>
              {title}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {open === "void" ? (
            <Alert tone="warning">
              {organization} · {money(total)}
            </Alert>
          ) : (
            <FormField
              label={tc("amount") + " (" + currency + ")"}
              required
              error={errors.amount}
              hint={t("balanceDue") + ": " + money(balance)}
            >
              <Input
                type="number"
                step="0.01"
                min="0.01"
                max={balance}
                value={f.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </FormField>
          )}
          {open === "pay" ? (
            <>
              <FormField label={t("paymentMethod")}>
                <Select
                  value={f.method}
                  onChange={(e) => set("method", e.target.value)}
                  options={methods.map((value) => ({ value, label: c[value] }))}
                />
              </FormField>
              <FormField label={t("reference")}>
                <Input value={f.reference} maxLength={120} onChange={(e) => set("reference", e.target.value)} />
              </FormField>
              <FormField label={t("paidOn")} required error={errors.paid_on}>
                <Input
                  type="date"
                  max={isoDatePlusDays(0)}
                  value={f.paid_on}
                  onChange={(e) => set("paid_on", e.target.value)}
                />
              </FormField>
            </>
          ) : (
            <FormField label={tc("reason")} required error={errors.reason}>
              <Textarea rows={3} maxLength={500} value={f.reason} onChange={(e) => set("reason", e.target.value)} />
            </FormField>
          )}
        </div>
      </Modal>
    </>
  );
}
