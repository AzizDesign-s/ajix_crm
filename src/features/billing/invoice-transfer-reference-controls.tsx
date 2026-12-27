"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CardBody } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils";
import type { TransferReferenceView } from "./invoice-transfer-reference-view";
import { updateInvoiceTransferReference } from "./invoice-transfer-reference-action";
type Action = "withdrawn" | "reviewed" | "declined";
export function InvoiceTransferReferenceControls({
  organization,
  invoice,
  locale,
  platform,
  canManage,
  data,
}: {
  organization: string;
  invoice: string;
  locale: string;
  platform: boolean;
  canManage: boolean;
  data: TransferReferenceView;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const router = useRouter();
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState<{ id: string; intent: Action } | null>(null);
  const labels = {
    pending: t("Pending review", "بانتظار المراجعة"),
    withdrawn: t("Withdrawn", "مسحوب"),
    reviewed: t("Reviewed, not verified by bank", "تمت المراجعة دون تحقق بنكي"),
    declined: t("Declined", "مرفوض"),
  };
  const actions = {
    withdrawn: t("Withdraw", "سحب"),
    reviewed: t("Mark reviewed", "تسجيل المراجعة"),
    declined: t("Decline", "رفض"),
  };
  const run = (input: object) => {
    setNotice("");
    start(async () => {
      const status = await updateInvoiceTransferReference({ organization, invoice, ...input }).catch(
        () => "unavailable" as const,
      );
      setNotice(
        {
          ...labels,
          submitted: t(
            "Reference submitted. The invoice balance is unchanged.",
            "أُرسل المرجع. رصيد الفاتورة لم يتغير.",
          ),
          duplicate: t(
            "This invoice already has a reference pending review.",
            "توجد إشارة تحويل قيد المراجعة لهذه الفاتورة.",
          ),
          not_pending: t("This reference is no longer pending.", "لم يعد المرجع قيد المراجعة."),
          invalid: t(
            "Enter a valid transfer reference and transfer date on or after issue and no later than today UTC.",
            "أدخل مرجع تحويل صالحًا وتاريخًا من يوم إصدار الفاتورة وحتى اليوم بالتوقيت العالمي.",
          ),
          conflict: t(
            "The invoice is being updated. Refresh and try again.",
            "الفاتورة قيد التحديث. حدّث الصفحة وحاول مرة أخرى.",
          ),
          unavailable: t("This reference action is unavailable.", "إجراء المرجع غير متاح."),
          forbidden: t("You do not have permission to update this reference.", "ليس لديك إذن لتحديث هذا المرجع."),
        }[status],
      );
      setConfirmation(null);
      router.refresh();
    });
  };
  return (
    <CardBody className="space-y-4">
      {!platform && canManage && data.can_submit && !data.rows.some((r) => r.status === "pending") ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            run({ intent: "submit", reference: fields.get("reference"), date: fields.get("date") });
          }}
        >
          <p className="text-sm text-muted">
            {t(
              "Only enter the transfer reference shown on your receipt. Do not enter card or bank account details.",
              "أدخل مرجع التحويل الظاهر في الإيصال فقط. لا تدخل بيانات بطاقة أو حساب بنكي.",
            )}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 space-y-1 text-sm">
              <span>{t("Transfer reference", "مرجع التحويل")}</span>
              <Input
                dir="ltr"
                name="reference"
                minLength={4}
                maxLength={40}
                pattern="[A-Za-z0-9][A-Za-z0-9\x2d]{3,39}"
                required
                disabled={busy}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>{t("Transfer date", "تاريخ التحويل")}</span>
              <Input type="date" name="date" required disabled={busy} />
            </label>
            <Button type="submit" disabled={busy}>
              {t("Submit for review", "إرسال للمراجعة")}
            </Button>
          </div>
        </form>
      ) : null}
      {platform && canManage ? (
        <Link className={buttonClass("outline", "sm")} href="/admin/billing/payments/reconcile">
          {t("Open manual payment reconciliation", "فتح المطابقة اليدوية للمدفوعات")}
        </Link>
      ) : null}
      <p role="status" className={notice ? "text-sm" : "sr-only"}>
        {notice}
      </p>
      {data.rows.length === 0 ? (
        <p className="text-sm text-muted">{t("No transfer references submitted.", "لم تُرسل مراجع تحويل.")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {data.rows.map((r) => (
            <li className="space-y-2 py-3" key={r.id}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <bdi className="break-all">{r.reference}</bdi>
                <time dateTime={r.transfer_on}>{formatDate(r.transfer_on, locale)}</time>
                <Badge>{labels[r.status]}</Badge>
              </div>
              {canManage && r.status === "pending" ? (
                <div className="flex flex-wrap gap-2">
                  {confirmation?.id === r.id ? (
                    <>
                      <span className="self-center text-sm">{actions[confirmation.intent]}?</span>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => run({ intent: confirmation.intent, request: r.id })}
                      >
                        {t("Confirm", "تأكيد")}
                      </Button>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmation(null)}>
                        {t("Go back", "رجوع")}
                      </Button>
                    </>
                  ) : (
                    (platform ? (["reviewed", "declined"] as const) : (["withdrawn"] as const)).map((intent) => (
                      <Button
                        size="sm"
                        variant="outline"
                        key={intent}
                        disabled={busy}
                        onClick={() => setConfirmation({ id: r.id, intent })}
                      >
                        {actions[intent]}
                      </Button>
                    ))
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </CardBody>
  );
}
