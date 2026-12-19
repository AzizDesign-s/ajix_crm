const en = {
  columns: "Columns",
  reset: "Reset columns",
  actions: "Actions",
  details: "View details",
  job: "Job",
  event: "Webhook event",
  provider: "Provider",
  schedule: "Schedule",
  activity: "Activity",
  reference: "Reference",
  signature: "Signature",
  organization: "Organization",
};
const ar: typeof en = {
  columns: "الأعمدة",
  reset: "إعادة ضبط الأعمدة",
  actions: "الإجراءات",
  details: "عرض التفاصيل",
  job: "المهمة",
  event: "إشعار ويب",
  provider: "المزود",
  schedule: "الجدول الزمني",
  activity: "النشاط",
  reference: "المرجع",
  signature: "التوقيع",
  organization: "المؤسسة",
};
export function operationsStructureCopy(locale: string) {
  return locale === "ar" ? ar : en;
}
