"use client";
import { useActionState } from "react";
import { CURRENCIES } from "@/config/site";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { ReconciliationState } from "@/features/platform/payment-reconciliation";
import { compareStatementEntry } from "./actions";
import { OptimusField } from "@/components/platform/optimus-field";

const tones: Partial<Record<ReconciliationState["status"], "success" | "warning" | "info">> = {
  confirmed: "success",
  exact: "success",
  already_confirmed: "info",
  none: "warning",
  ambiguous: "warning",
};

export function ReconcileForm({ ar, canConfirm }: { ar: boolean; canConfirm: boolean }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [state, action, pending] = useActionState<ReconciliationState, FormData>(compareStatementEntry, {
    status: "idle",
  });
  const messages = {
    idle: "",
    confirmed: tr("Internal match saved. Settlement is not verified.", "حُفظت المطابقة الداخلية. لم تُتحقق التسوية."),
    already_confirmed: tr(
      "This exact link was already confirmed. No duplicate was saved.",
      "تم تأكيد هذه المطابقة سابقاً. لم تُحفظ نسخة مكررة.",
    ),
    conflict: tr(
      "The payment or statement line is already linked to another match.",
      "الدفعة أو سطر الكشف مرتبط بالفعل بمطابقة أخرى.",
    ),
    invalid_confirmation: tr(
      "Enter a valid source alias and statement line ID, and acknowledge your review.",
      "أدخل اسماً مستعاراً صالحاً ومعرّف سطر الكشف وأكّد مراجعته.",
    ),

    invalid: tr(
      "Enter a valid invoice number, currency, payment date and positive amount. The register supports two decimal places of precision.",
      "أدخل رقم فاتورة وعملة وتاريخ دفع ومبلغاً موجباً صالحاً. يدعم السجل دقة منزلتين عشريتين.",
    ),
    unavailable: tr("Could not compare this entry. Try again.", "تعذرت مقارنة هذا القيد. حاول مجدداً."),
    none: tr("No recorded payment matches all four fields.", "لا توجد دفعة مسجلة تطابق الحقول الأربعة."),
    exact: tr(
      "One recorded payment matches all four fields. This does not verify settlement.",
      "دفعة مسجلة واحدة تطابق الحقول الأربعة. لا يؤكد ذلك التسوية.",
    ),
    ambiguous: tr(
      "Multiple recorded payments match. Compare the original records before drawing a conclusion.",
      "عدة دفعات مسجلة متطابقة. راجع السجلات الأصلية قبل الاستنتاج.",
    ),
  };
  return (
    <form action={action} className="space-y-5 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <OptimusField
          label={tr("Invoice number", "رقم الفاتورة")}
          help={tr("Use the exact number from the invoice.", "استخدم الرقم المطابق للفاتورة.")}
          required
        >
          <Input name="invoice" maxLength={120} required />
        </OptimusField>
        <OptimusField
          label={tr("Currency", "العملة")}
          help={tr("Choose the currency of the statement entry.", "اختر عملة القيد في كشف الحساب.")}
          required
        >
          <Select
            name="currency"
            defaultValue=""
            required
            options={[
              { value: "", label: tr("Select currency", "اختر العملة"), disabled: true },
              ...CURRENCIES.map((currency) => ({ value: currency, label: currency })),
            ]}
          />
        </OptimusField>
        <OptimusField
          label={tr("Amount", "المبلغ")}
          help={tr(
            "Enter a positive amount using a decimal point and no thousands separator.",
            "أدخل مبلغاً موجباً باستخدام نقطة عشرية دون فاصل للآلاف.",
          )}
          required
        >
          <Input dir="ltr" name="amount" inputMode="decimal" maxLength={16} required />
        </OptimusField>
        <OptimusField
          label={tr("Payment date", "تاريخ الدفع")}
          help={tr(
            "Compare against the exact date recorded in the register.",
            "تتم المقارنة مع التاريخ المسجل في السجل.",
          )}
          required
        >
          <Input name="date" type="date" required />
        </OptimusField>
      </div>
      <Button type="submit" disabled={pending}>
        {tr("Compare entry", "قارن القيد")}
      </Button>
      {canConfirm ? (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1 font-medium">{tr("Confirm a reviewed match", "تأكيد المطابقة بعد المراجعة")}</legend>
          <p className="text-sm text-muted">
            {tr(
              "Optional. Compare against the original statement first. This saves an internal marker only; it never verifies settlement or changes balances.",
              "اختياري. راجع كشف الحساب الأصلي أولاً. يُحفظ مؤشر داخلي فقط، دون التحقق من التسوية أو تغيير الأرصدة.",
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <OptimusField
              label={tr("Stable source account alias", "الاسم المستعار الثابت لحساب المصدر")}
              help={tr(
                "Use the same internal alias for the same bank account, for example treasury-aed. Do not enter an account number.",
                "استخدم الاسم الداخلي نفسه للحساب المصرفي نفسه، ولا تدخل رقم الحساب.",
              )}
            >
              <Input name="source" dir="ltr" maxLength={64} />
            </OptimusField>
            <OptimusField
              label={tr("Immutable statement line ID", "المعرّف الثابت لسطر كشف الحساب")}
              help={tr(
                "Use the bank transaction ID or the original statement ID combined with its line number. Reuse the exact identifier on retries.",
                "استخدم معرّف المعاملة أو معرّف الكشف الأصلي مع رقم السطر. أعد استخدام المعرّف نفسه عند المحاولة مجدداً.",
              )}
            >
              <Input name="line" dir="ltr" maxLength={96} />
            </OptimusField>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="reviewed" />
            {tr("I checked this line against the original statement.", "راجعت هذا السطر في كشف الحساب الأصلي.")}
          </label>
          <Button name="intent" value="confirm" type="submit" disabled={pending} variant="outline">
            {tr("Confirm internal match", "تأكيد المطابقة الداخلية")}
          </Button>
        </fieldset>
      ) : null}
      <div role="status" className="empty:hidden">
        {pending ? (
          <p className="text-sm text-muted">{tr("Comparing…", "جارٍ المقارنة…")}</p>
        ) : state.status === "idle" ? null : (
          <Alert tone={tones[state.status] ?? "danger"}>{messages[state.status]}</Alert>
        )}
      </div>
    </form>
  );
}
