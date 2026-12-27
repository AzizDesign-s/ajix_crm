import { z } from "zod";
export const readRestrictedCapacityInquiries = z.object({
  subscription_id: z.uuid(),
  version: z.uuid().nullable(),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        license_key: z.enum(["lite", "billing"]),
        requested_total: z.number().int().min(1).max(100000),
        status: z.enum(["pending", "cancelled", "reviewed", "declined"]),
        requested_at: z.iso.datetime({ offset: true }),
        resolved_at: z.iso.datetime({ offset: true }).nullable(),
        current_version: z.boolean(),
      }),
    )
    .max(20),
});
export type RestrictedCapacityInquiryView = z.infer<typeof readRestrictedCapacityInquiries>;

const words = {
  en: {
    title: "Lite and Billing capacity inquiries",
    description:
      "Request manual review of a desired seat total. An inquiry does not reserve seats, change pricing, grant access, or turn on restricted licenses.",
    request: "Request review",
    type: "License class",
    total: "Desired total seats",
    lite: "Lite",
    billing: "Billing only",
    noItems: "No restricted capacity inquiries.",
    unavailable: "Restricted capacity inquiries are unavailable.",
    oldVersion: "Previous plan version",
    back: "Back",
    confirm: "Confirm",
    cancel: "Cancel inquiry",
    reviewed: "Mark reviewed",
    declined: "Decline inquiry",
    states: {
      pending: "Pending review",
      cancelled: "Cancelled",
      reviewed: "Reviewed. No changes applied.",
      declined: "Declined",
    },
    results: {
      requested: "Inquiry saved for manual review.",
      duplicate: "An inquiry for this license class is already pending for this plan.",
      cancelled: "Inquiry cancelled.",
      reviewed: "Review recorded. No changes applied.",
      declined: "Inquiry declined.",
      not_pending: "This inquiry is no longer actionable.",
      conflict: "The current subscription changed. Refresh and try again.",
      invalid: "Enter a valid number of seats.",
      forbidden: "Requires authorized access and two-factor verification.",
      unavailable: "Could not confirm the result.",
    },
  },
  ar: {
    title: "طلبات مراجعة سعة التراخيص المحدودة والفوترة",
    description:
      "اطلب مراجعة يدوية لإجمالي المقاعد المطلوب. لا يحجز الطلب مقاعد ولا يغير الأسعار أو الصلاحيات ولا يشغل التراخيص المقيدة.",
    request: "طلب المراجعة",
    type: "فئة الترخيص",
    total: "إجمالي المقاعد المطلوب",
    lite: "محدود",
    billing: "الفوترة فقط",
    noItems: "لا توجد طلبات مراجعة لهذه التراخيص.",
    unavailable: "طلبات مراجعة سعة التراخيص المقيدة غير متاحة.",
    oldVersion: "إصدار سابق من الخطة",
    back: "رجوع",
    confirm: "تأكيد",
    cancel: "إلغاء الطلب",
    reviewed: "تسجيل المراجعة",
    declined: "رفض الطلب",
    states: {
      pending: "بانتظار المراجعة",
      cancelled: "ملغى",
      reviewed: "تمت المراجعة دون إجراء تغيير.",
      declined: "مرفوض",
    },
    results: {
      requested: "تم حفظ الطلب للمراجعة اليدوية.",
      duplicate: "يوجد طلب معلق لهذه الفئة في الخطة الحالية.",
      cancelled: "تم إلغاء الطلب.",
      reviewed: "تم تسجيل المراجعة دون إجراء تغيير.",
      declined: "تم رفض الطلب.",
      not_pending: "لم يعد هذا الطلب قابلا للإجراء.",
      conflict: "تغير الاشتراك الحالي. حدث الصفحة وحاول مجددا.",
      invalid: "أدخل عددا صالحا من المقاعد.",
      forbidden: "يتطلب وصولا مصرحا به والتحقق بخطوتين.",
      unavailable: "تعذر تأكيد النتيجة.",
    },
  },
};
export const capacityInquiryCopy = (locale: string) => (locale === "ar" ? words.ar : words.en);
