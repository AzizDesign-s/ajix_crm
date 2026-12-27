import { z } from "zod";
export const grantHistoryStatus = z.enum(["pending", "approved", "denied", "expired", "revoked"]);
export const grantHistory = z
  .array(
    z
      .object({
        id: z.uuid(),
        requested_at: z.string(),
        decided_at: z.string().nullable(),
        starts_at: z.string().nullable(),
        expires_at: z.string().nullable(),
        revoked_at: z.string().nullable(),
        duration_hours: z.number().int().min(1).max(72),
        status: grantHistoryStatus,
        modules: z
          .array(z.object({ key: z.string(), name: z.string(), name_ar: z.string().nullable() }).strict())
          .max(30),
        incomplete_scope: z.boolean(),
      })
      .strict(),
  )
  .max(31);
export function supportGrantHistoryCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    title: t("Support access history", "سجل وصول الدعم"),
    description: t(
      "Review time-limited support requests and their outcomes. This view cannot change access.",
      "راجع طلبات الدعم المؤقتة ونتائجها. لا يتيح هذا السجل تغيير الوصول.",
    ),
    heading: t("Requests", "طلبات الوصول"),
    all: t("All statuses", "كل الحالات"),
    status: {
      pending: t("Requested", "مطلوب"),
      approved: t("Approved", "مقبول"),
      denied: t("Denied", "مرفوض"),
      expired: t("Expired", "منتهي"),
      revoked: t("Revoked", "ملغى"),
    },
    requested: t("Requested at", "وقت الطلب"),
    decided: t("Decision recorded", "وقت القرار"),
    starts: t("Access start", "بداية الوصول"),
    ends: t("Scheduled deadline", "الموعد المحدد للانتهاء"),
    expired: t("Access expired", "وقت انتهاء الوصول"),
    revoked: t("Access revoked", "وقت إلغاء الوصول"),
    scope: t("Requested module scope", "نطاق الوحدات المطلوب"),
    hours: t("Requested duration (hours)", "المدة المطلوبة (بالساعات)"),
    unknown: t("Some historical module keys are unavailable.", "بعض الوحدات التاريخية غير متاحة."),
    empty: t("No support access requests match this view.", "لا توجد طلبات وصول للدعم تطابق هذا العرض."),
    error: t("Support access history could not be loaded.", "تعذر تحميل سجل وصول الدعم."),
    previous: t("Previous", "السابق"),
    next: t("Next", "التالي"),
    pages: t("History pages", "صفحات السجل"),
    currentEmpty: t("No active access or requests awaiting a decision.", "لا يوجد وصول نشط أو طلبات بانتظار القرار."),
    back: t("Back to Security", "العودة إلى الأمان"),
    manage: t("Manage current support access", "إدارة وصول الدعم الحالي"),
    expiresHint: t(
      "Expired means the access deadline has passed, even before maintenance updates the record.",
      "تعني حالة انتهاء الوصول أن الموعد قد مر، حتى قبل تحديث السجل بواسطة الصيانة.",
    ),
  };
}
