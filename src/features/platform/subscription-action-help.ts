/** The one step that normally comes next for a subscription in this state. */
export function mainSubscriptionAction(status: string) {
  switch (status) {
    case "trialing":
      return "activate";
    case "active":
    case "grace":
    case "expired":
      return "renew";
    case "suspended":
      return "reactivate";
    case "cancelled":
      return "new_subscription";
    default:
      return null;
  }
}

const help: Record<string, [string, string]> = {
  activate: [
    "Starts a paid period from today with the cycle, length and price you choose.",
    "يبدأ فترة مدفوعة من اليوم بالدورة والمدة والسعر الذي تختاره.",
  ],
  renew: [
    "Adds more time to the current plan. The customer keeps everything they have now.",
    "يضيف مدة إلى الباقة الحالية، ويحتفظ العميل بكل ما لديه الآن.",
  ],
  reactivate: [
    "Opens the workspace again with the same plan and dates. Use this after a suspension.",
    "يعيد فتح مساحة العمل بالباقة والتواريخ نفسها. استخدمه بعد التعليق.",
  ],
  new_subscription: [
    "Starts a fresh subscription. Pick the package, cycle and price again.",
    "يبدأ اشتراكاً جديداً. اختر الباقة والدورة والسعر من جديد.",
  ],
  start_trial: ["Gives free days to try the CRM before paying.", "يمنح أياماً مجانية لتجربة النظام قبل الدفع."],
  change_package: [
    "Moves the customer to another package, now or when this period ends.",
    "ينقل العميل إلى باقة أخرى، الآن أو عند انتهاء هذه الفترة.",
  ],
  update_limits: [
    "Changes how many people, how much storage and how many grace days this customer has.",
    "يغيّر عدد المستخدمين ومساحة التخزين وأيام المهلة لهذا العميل.",
  ],
  cancel_scheduled_change: [
    "Keeps the current package by removing the change that is waiting.",
    "يبقي الباقة الحالية بإزالة التغيير المجدول.",
  ],
  suspend: [
    "Closes the workspace for now. Nothing is deleted and you can reactivate it.",
    "يغلق مساحة العمل مؤقتاً. لا يُحذف شيء ويمكنك إعادة التفعيل.",
  ],
  expire: [
    "Ends the period today. The customer can still read their data but not change it.",
    "ينهي الفترة اليوم. يبقى بإمكان العميل قراءة بياناته دون تعديلها.",
  ],
  cancel: [
    "Ends the subscription for good. Coming back needs a new subscription.",
    "ينهي الاشتراك نهائياً. تتطلب العودة اشتراكاً جديداً.",
  ],
};
export function subscriptionActionHelp(locale: string) {
  return Object.fromEntries(Object.entries(help).map(([key, text]) => [key, text[locale === "ar" ? 1 : 0]]));
}
