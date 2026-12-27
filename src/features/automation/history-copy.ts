export const executionStatuses = ["queued", "running", "succeeded", "failed", "skipped"] as const;
export type ExecutionStatus = (typeof executionStatuses)[number];
export const executionTriggers = [
  "lead.created",
  "lead.assigned",
  "lead.status_changed",
  "deal.created",
  "deal.stage_changed",
  "quotation.approved",
  "task.overdue",
] as const;

const copy = {
  en: {
    search: "Search workflow names",
    attempts: "Attempts",
    finished: "Finished",
    none: "No executions match this view.",
    note: "History is read-only. You cannot replay executions here. Internal diagnostics are not shown.",
    unknown: "Unknown",
    statuses: { queued: "Queued", running: "Running", succeeded: "Succeeded", failed: "Failed", skipped: "Skipped" },
    entities: { lead: "Lead", deal: "Deal", quotation: "Quotation", activity: "Activity" },
  },
  ar: {
    search: "البحث بأسماء سير العمل",
    attempts: "المحاولات",
    finished: "وقت الانتهاء",
    none: "لا توجد عمليات تنفيذ تطابق طريقة العرض هذه.",
    note: "السجل للقراءة فقط. لا يمكن إعادة تشغيل العمليات من هنا، ولا تظهر تفاصيل التشخيص الداخلية.",
    unknown: "غير معروف",
    statuses: {
      queued: "في قائمة الانتظار",
      running: "قيد التشغيل",
      succeeded: "نجح",
      failed: "فشل",
      skipped: "تم التخطي",
    },
    entities: { lead: "عميل محتمل", deal: "صفقة", quotation: "عرض سعر", activity: "نشاط" },
  },
};

export function automationHistoryCopy(locale: string) {
  return locale === "ar" ? copy.ar : copy.en;
}
