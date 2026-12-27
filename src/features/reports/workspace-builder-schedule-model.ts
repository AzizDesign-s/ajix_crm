import { z } from "zod";
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const date = z.iso.datetime({ offset: true });
const zone = z
  .string()
  .min(1)
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  });
export const builderScheduleFrequency = z.enum(["daily", "weekly"]);
const inactive = z.object({ status: z.enum(["off", "unsupported", "mfa_needed", "occupied", "busy"]) }).strict();
const active = z
  .object({
    status: z.literal("active"),
    frequency: builderScheduleFrequency,
    zone,
    nextAt: date,
    expiresAt: date,
    history: z
      .array(
        z
          .object({
            dueAt: date,
            ranAt: date,
            counts: z.object({ open: count, won: count, lost: count }).strict(),
          })
          .strict()
          .refine((row) => Date.parse(row.ranAt) >= Date.parse(row.dueAt)),
      )
      .max(10),
  })
  .strict();
export const builderScheduleState = z.union([active, inactive]);
export type BuilderScheduleState = z.infer<typeof builderScheduleState>;
export const scheduleActionInput = z.discriminatedUnion("enable", [
  z.strictObject({ definition: z.uuid(), enable: z.literal(true), frequency: builderScheduleFrequency }),
  z.strictObject({ definition: z.uuid(), enable: z.literal(false) }),
]);
export const scheduleActionResult = z.enum(["active", "off", "unsupported", "mfa_needed", "occupied", "busy"]);
export function builderScheduleCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    title: t("Private scheduled refresh", "تحديث خاص مجدول"),
    description: t(
      "Set a refresh due at local midnight daily or on Mondays. An actual run requires the configured daily maintenance worker; midnight is a due time, not guaranteed delivery.",
      "اضبط موعد تحديث عند منتصف الليل محلياً يومياً أو أيام الاثنين. يتطلب التشغيل الفعلي عامل الصيانة اليومي المهيأ؛ منتصف الليل هو موعد الاستحقاق وليس وقت تسليم مضموناً.",
    ),
    note: t(
      "One active schedule per account and workspace. Results cover the same saved UTC dates and show counts only. The opt-in expires after 30 days, keeps the last 10 actual runs while active, and never sends email or shares data. Missed runs more than 26 hours late are skipped.",
      "جدول نشط واحد لكل حساب ومساحة عمل. تشمل النتائج تواريخ UTC المحفوظة نفسها وتعرض الأعداد فقط. تنتهي الموافقة بعد 30 يوماً وتحفظ آخر 10 عمليات فعلية أثناء التفعيل، ولا يتم إرسال بريد أو مشاركة بيانات. يتم تخطي العمليات الفائتة لأكثر من 26 ساعة.",
    ),
    frequency: t("Refresh frequency", "تكرار التحديث"),
    daily: t("Daily", "يومياً"),
    weekly: t("Weekly (Monday)", "أسبوعياً (الاثنين)"),
    enable: t("Enable private refresh", "تفعيل التحديث الخاص"),
    disable: t("Stop and clear results", "إيقاف ومسح النتائج"),
    off: t("Not scheduled", "غير مجدول"),
    active: t("Scheduled", "مجدول"),
    unsupported: t(
      "Requires a Full user with All-record Reports and Deals read access and visible status and creation-date fields.",
      "يتطلب مستخدماً كاملاً بصلاحية عرض جميع سجلات التقارير والصفقات وحقلي الحالة وتاريخ الإنشاء.",
    ),
    mfa_needed: t("Verify your second factor to manage a schedule.", "تحقق من عامل المصادقة الثاني لإدارة الجدول."),
    occupied: t(
      "Stop the other active report schedule before enabling this one.",
      "أوقف جدولة التقرير النشط الآخر قبل تفعيل هذا التقرير.",
    ),
    busy: t("Schedule is busy. Refresh or try again.", "الجدول مشغول. حدّث الصفحة أو حاول مجدداً."),
    unavailable: t("The schedule could not be loaded.", "تعذر تحميل الجدول."),
    failed: t(
      "The change could not be confirmed. Refresh or retry.",
      "تعذر تأكيد التغيير. حدّث الصفحة أو أعد المحاولة.",
    ),
    next: t("Next due", "الموعد التالي"),
    expires: t("Opt-in expires", "انتهاء الموافقة"),
    history: t("Actual scheduled runs", "عمليات مجدولة فعلية"),
    due: t("Due window", "موعد الاستحقاق"),
    ran: t("Actual run", "التشغيل الفعلي"),
    open: t("Open", "مفتوحة"),
    won: t("Won", "رابحة"),
    lost: t("Lost", "خاسرة"),
    empty: t("No actual scheduled runs recorded yet.", "لم تُسجّل أي عمليات مجدولة فعلية بعد."),
  };
}
