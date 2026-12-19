export function analyticsDrilldownCopy(locale: string) {
  return locale === "ar"
    ? {
        workspaces: "الإيرادات حسب مساحة العمل",
        workspacesHelp: (currency: string) =>
          `أعلى 20 مساحة عمل حسب المبلغ المفوتر خلال الأشهر المحددة بعملة ${currency}، دون تحويل.`,
        workspaceRestricted: "يلزم إذن قراءة المؤسسات والفوترة لعرض تفاصيل مساحات العمل.",
        invoices: "عدد الفواتير",
        payments: "عدد الدفعات",
        packages: "الاشتراكات الحالية حسب الباقة",
        packagesHelp: (currency: string) =>
          `أعلى 20 باقة حسب الاشتراكات النشطة والتجريبية الحالية بعملة ${currency}، لا الإيرادات التاريخية ولا الأشهر المحددة.`,
        active: "نشط",
        trialing: "تجريبي",
        churn: "أحداث فقد الاشتراكات",
        churnHelp: "الأحداث المسجّلة خلال الأشهر المحددة بجميع العملات. لا تُعرض الملاحظات.",
        cancel: "أحداث إلغاء الاشتراك",
        graceExpired: "أحداث انتهاء فترة السماح",
        unavailable: "تعذّر تحميل تفاصيل التقرير.",
        unclassifiedRisk: "مؤشر غير مصنّف",
      }
    : {
        workspaces: "Revenue by workspace",
        workspacesHelp: (currency: string) =>
          `Top 20 workspaces by invoiced amount in the selected months, in ${currency} only. No conversion.`,
        workspaceRestricted: "Workspace breakdown requires both Organizations and Billing read access.",
        invoices: "Invoices",
        payments: "Payments",
        packages: "Current subscriptions by package",
        packagesHelp: (currency: string) =>
          `Top 20 packages by current active and trial subscriptions priced in ${currency}. Not historical revenue or filtered by months.`,
        active: "Active",
        trialing: "Trial",
        churn: "Subscription churn events",
        churnHelp: "Recorded events in the selected months across all currencies. Notes are not shown.",
        cancel: "Cancellation events",
        graceExpired: "Grace period expiration events",
        unavailable: "The report breakdown could not be loaded.",
        unclassifiedRisk: "Unclassified signal",
      };
}
