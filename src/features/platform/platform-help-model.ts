import { canPlatform, type PlatformAccess } from "@/lib/permissions";

const guides = [
  {
    id: "organizations",
    permission: "organizations.read",
    href: "/admin/organizations",
    en: [
      "Find an organization",
      "Search by organization name or slug. Open its record to review the workspace; editing is available only with organization management access.",
    ],
    ar: [
      "العثور على مؤسسة",
      "ابحث باسم المؤسسة أو معرّفها المختصر. افتح السجل لمراجعة مساحة العمل؛ يتطلب التعديل صلاحية إدارة المؤسسات.",
    ],
  },
  {
    id: "support",
    permission: "support.read",
    href: "/admin/support",
    en: [
      "Review a support ticket",
      "Open a ticket to review the conversation. If reply controls are available, check whether you are adding an internal note or replying to the customer before submitting.",
    ],
    ar: [
      "مراجعة تذكرة دعم",
      "افتح التذكرة لمراجعة المحادثة. إذا كانت أدوات الرد متاحة، تحقق من اختيار ملاحظة داخلية أو رد للعميل قبل الإرسال.",
    ],
  },
  {
    id: "announcements",
    permission: "announcements.manage",
    href: "/admin/announcements",
    en: [
      "Prepare a workspace announcement",
      "Save a draft, preview it, then check the audience and publication dates. Publishing makes the notice eligible to appear in workspaces; it does not send email.",
    ],
    ar: [
      "إعداد إعلان لمساحة العمل",
      "احفظ مسودة وعاينها ثم تحقق من الجمهور وتواريخ النشر. يتيح النشر عرض الإعلان داخل مساحات العمل ولا يرسل بريدًا إلكترونيًا.",
    ],
  },
  {
    id: "integrations",
    permission: "integrations.read",
    href: "/admin/integrations",
    en: [
      "Review background activity",
      "Open Jobs, Webhooks, or System Health & Jobs. Recorded activity and configuration indicators do not verify scheduler uptime or provider connectivity.",
    ],
    ar: [
      "مراجعة النشاط في الخلفية",
      "افتح المهام أو إشعارات الويب أو حالة النظام والمهام. النشاط المسجل وإشارات الإعداد لا تؤكد تشغيل المجدول أو اتصال موفري الخدمات.",
    ],
  },
  {
    id: "audit",
    permission: "audit.read",
    href: "/admin/audit",
    en: [
      "Review the audit trail",
      "Filter by scope, actor, or UTC date. Open the event detail to see the available metadata; raw changes and network details are not shown.",
    ],
    ar: [
      "مراجعة سجل التدقيق",
      "صفِّ حسب النطاق أو نوع المنفذ أو التاريخ بالتوقيت العالمي. افتح تفاصيل الحدث لعرض البيانات المتاحة؛ لا تظهر التغييرات الخام أو تفاصيل الشبكة.",
    ],
  },
] as const;

export function platformHelpGuides(access: PlatformAccess, locale: string) {
  return guides
    .filter(({ permission }) => canPlatform(access, permission))
    .map((guide) => {
      const [title, body] = locale === "ar" ? guide.ar : guide.en;
      return { id: guide.id, href: guide.href, title, body };
    });
}
