import { z } from "zod";
import { CURRENCIES } from "@/config/site";
export const spendCurrency = z.enum(CURRENCIES);
export const amountPattern = /^\d{1,12}(?:\.\d{1,3})?$/;
export function validCampaignSpend(amount: string, currency: string) {
  return (
    amountPattern.test(amount) &&
    spendCurrency.safeParse(currency).success &&
    (["OMR", "BHD", "KWD"].includes(currency) || (amount.split(".")[1]?.length ?? 0) <= 2)
  );
}
export const campaignSpendRows = z
  .array(
    z
      .object({
        id: z.uuid(),
        amount: z.string().regex(amountPattern).nullable(),
        currency: spendCurrency.nullable(),
        revision: z.number().int().nonnegative(),
        cost_per_lead: z.string().regex(amountPattern).nullable(),
        cost_count: z.number().int().nonnegative().nullable(),
      })
      .strict(),
  )
  .max(100);
export type CampaignSpend = z.infer<typeof campaignSpendRows>[number];
export function campaignSpendCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    actual: t("Actual spend (manual)", "الإنفاق الفعلي (يدوي)"),
    cost: t("Cost per lead", "التكلفة لكل عميل محتمل"),
    edit: t("Record actual spend", "تسجيل الإنفاق الفعلي"),
    notSet: t("Not recorded", "غير مسجل"),
    unavailable: t("Unavailable", "غير متاح"),
    description: t(
      "Enter total campaign spend to date, not its planned budget. AJIX does not fetch or verify provider spend.",
      "أدخل إجمالي إنفاق الحملة حتى الآن، لا ميزانيتها المخططة. لا يجلب AJIX إنفاق المزود ولا يتحقق منه.",
    ),
    hint: t(
      "Cost divides recorded spend by all current attributed, non-deleted leads. It requires full lead visibility and at least one lead; no currency conversion.",
      "تُقسم التكلفة المسجلة على جميع العملاء المحتملين الحاليين المنسوبين وغير المحذوفين. يلزم الوصول الكامل إلى العملاء المحتملين ووجود عميل واحد على الأقل، دون تحويل عملة.",
    ),
    amount: t("Amount", "المبلغ"),
    currency: t("Currency", "العملة"),
    save: t("Save actual spend", "حفظ الإنفاق الفعلي"),
    clear: t("Clear recorded spend", "مسح الإنفاق المسجل"),
    confirm: t(
      "This removes the recorded amount and cost per lead. It does not change the planned budget.",
      "يزيل هذا الإجراء المبلغ المسجل والتكلفة لكل عميل محتمل. لا يغيّر الميزانية المخططة.",
    ),
    cancel: t("Cancel", "إلغاء"),
    saved: t("Actual spend recorded.", "تم تسجيل الإنفاق الفعلي."),
    cleared: t("Recorded spend cleared.", "تم مسح الإنفاق المسجل."),
    conflict: t("Spend changed. Refresh before trying again.", "تغيّر الإنفاق. حدّث الصفحة قبل إعادة المحاولة."),
    failed: t("Could not update actual spend.", "تعذر تحديث الإنفاق الفعلي."),
    invalid: t(
      "Enter a decimal amount and supported currency (three decimals only for BHD, KWD and OMR).",
      "أدخل مبلغًا عشريًا وعملة مدعومة (ثلاث منازل عشرية للدينار البحريني والكويتي والريال العماني فقط).",
    ),
  };
}
