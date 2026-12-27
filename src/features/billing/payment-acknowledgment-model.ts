import { z } from "zod";
export const acknowledgmentData = z
  .object({
    organization: z.string().min(1).max(250),
    invoice_number: z.string().min(1).max(120),
    currency: z.string().regex(/^[A-Z]{3}$/),
    amount: z
      .string()
      .regex(/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/)
      .refine((v) => Number(v) > 0),
    paid_on: z.iso.date(),
  })
  .strict();
export const acknowledgedPaymentIds = z.array(z.uuid()).max(100);
export function acknowledgmentCopy(locale: string) {
  const ar = locale === "ar";
  const t = (en: string, a: string) => (ar ? a : en);
  return {
    title: t("Payment acknowledgment", "إقرار استلام دفعة"),
    download: t("Download acknowledgment", "تنزيل الإقرار"),
    organization: t("Organization", "المؤسسة"),
    invoice: t("Invoice", "الفاتورة"),
    reference: t("Payment applied to invoice", "دفعة مخصصة للفاتورة"),
    paidOn: t("Recorded payment date", "تاريخ الدفعة المسجل"),
    currency: t("Currency", "العملة"),
    amount: t("Recorded amount", "المبلغ المسجل"),
    status: t("Manually matched in AJIX", "تمت المطابقة يدويًا في AJIX"),
    note: t(
      "This acknowledges the recorded payment only. It is not a tax invoice, proof of bank settlement, or confirmation that the full invoice was paid.",
      "يقر هذا المستند بالدفعة المسجلة فقط. ولا يعد فاتورة ضريبية أو إثباتًا للتسوية البنكية أو تأكيدًا لسداد الفاتورة بالكامل.",
    ),
    historyHelp: t(
      "Acknowledgments are available only after a recorded payment has been manually matched in AJIX.",
      "تتوفر الإقرارات فقط بعد مطابقة الدفعة المسجلة يدويًا في AJIX.",
    ),
    unavailable: t("Acknowledgments could not be checked.", "تعذر التحقق من الإقرارات."),
  };
}
