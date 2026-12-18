const labels = {
  en: {
    personal: "My notification display",
    defaults: "Platform defaults",
    personalHelp:
      "Choose what you see in the Platform inbox and notification bell. These preferences do not affect customer workspaces.",
    defaultsHelp: "Applies to staff who use the platform default. Existing personal overrides are preserved.",
    read: "Show read notifications",
    preview: "Show notification previews",
    inherit: "Use platform default",
    show: "Show",
    hide: "Hide",
    notAvailable:
      "Email, digests, quiet hours, and event subscriptions aren’t available for Platform notifications yet. These settings do not send or suppress any notifications.",
    error: "Notification preferences couldn’t be loaded.",
    inboxError: "Platform notifications couldn’t be loaded.",
    settings: "Notification preferences",
  },
  ar: {
    personal: "عرض إشعاراتي",
    defaults: "الإعدادات الافتراضية للمنصة",
    personalHelp: "اختر ما يظهر في صندوق إشعارات المنصة وجرس الإشعارات. لا تؤثر هذه التفضيلات في مساحات عمل العملاء.",
    defaultsHelp: "تسري على الموظفين الذين يستخدمون إعدادات المنصة الافتراضية. وتبقى التفضيلات الشخصية كما هي.",
    read: "عرض الإشعارات المقروءة",
    preview: "عرض معاينات الإشعارات",
    inherit: "استخدام إعداد المنصة الافتراضي",
    show: "عرض",
    hide: "إخفاء",
    notAvailable:
      "لا تتوفر بعد خيارات البريد الإلكتروني أو الملخصات أو ساعات الهدوء أو الاشتراك في الأحداث لإشعارات المنصة. لا ترسل هذه الإعدادات أي إشعارات ولا توقفها.",
    error: "تعذّر تحميل تفضيلات الإشعارات.",
    inboxError: "تعذّر تحميل إشعارات المنصة.",
    settings: "تفضيلات الإشعارات",
  },
};
export const notificationPreferencesCopy = (locale: string) => (locale === "ar" ? labels.ar : labels.en);
