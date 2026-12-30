export const settingsAccessCopy = (locale: string) =>
  locale === "ar"
    ? {
        error: "تعذّر تحميل بيانات الوصول",
        retry: "إعادة المحاولة",
        noUsers: "لا توجد حسابات موظفين",
        noInvites: "لا توجد دعوات معلقة سارية",
        noRoles: "لا توجد أدوار على مستوى المنصة",
        noPermissions: "لا توجد صلاحيات معيّنة",
        pending: "الدعوات المعلقة",
        expires: "تنتهي",
        unnamed: "موظف بدون اسم",
        never: "لم يُسجّل بعد",
        lastSeen: "آخر نشاط",
        you: "حسابك",
        locked: "محمي",
        system: "دور النظام",
        active: "نشط",
        invited: "مدعو",
        deactivated: "معطّل",
        mfaOn: "التحقق بخطوتين مطلوب",
        mfaOff: "التحقق بخطوتين غير مطلوب",
      }
    : {
        error: "Couldn’t load access data",
        retry: "Try again",
        noUsers: "No staff accounts",
        noInvites: "No unexpired pending invitations",
        noRoles: "No platform roles",
        noPermissions: "No permissions assigned",
        pending: "Pending invitations",
        expires: "Expires",
        unnamed: "Unnamed staff member",
        never: "Not recorded yet",
        lastSeen: "Last seen",
        you: "Your account",
        locked: "Protected",
        system: "System role",
        active: "Active",
        invited: "Invited",
        deactivated: "Deactivated",
        mfaOn: "Two-step sign-in required",
        mfaOff: "Two-step sign-in not required",
      };

const arabicRoles: Record<string, [string, string]> = {
  super_admin: ["المسؤول الأعلى", "وصول كامل إلى المنصة."],
  platform_admin: ["مسؤول المنصة", "يدير المؤسسات والباقات والوحدات والإعدادات."],
  customer_success: ["مدير نجاح العملاء", "يُفعّل مؤسسات العملاء ويقدّم الدعم لها."],
  subscription_manager: ["مدير الاشتراكات", "يدير الاشتراكات والباقات."],
  finance_admin: ["مسؤول المالية", "يدير الفواتير والمدفوعات."],
  support_engineer: ["مهندس الدعم الفني", "يتعامل مع التذاكر وعمليات التكامل ويمكنه طلب وصول يوافق عليه العميل."],
  auditor: ["المدقّق", "وصول للقراءة فقط إلى سجلات المنصة والتدقيق."],
};

export function accessRoleText(role: { key: string; name: string; description?: string | null }, locale: string) {
  const translated = locale === "ar" ? arabicRoles[role.key] : undefined;
  return { name: translated?.[0] ?? role.name, description: translated?.[1] ?? role.description ?? undefined };
}

const permissionAreas: Record<string, [string, string]> = {
  platform: ["Everything", "كل شيء"],
  dashboard: ["Dashboard", "لوحة التحكم"],
  organizations: ["Organizations", "المؤسسات"],
  subscriptions: ["Subscriptions", "الاشتراكات"],
  packages: ["Packages", "الباقات"],
  modules: ["Modules", "الوحدات"],
  billing: ["Billing", "الفوترة"],
  platform_users: ["Staff", "الموظفون"],
  platform_roles: ["Staff roles", "أدوار الموظفين"],
  support: ["Support", "الدعم"],
  analytics: ["Analytics", "التحليلات"],
  integrations: ["Integrations", "التكاملات"],
  audit: ["Audit log", "سجل التدقيق"],
  announcements: ["Announcements", "الإعلانات"],
  settings: ["Settings", "الإعدادات"],
};
const permissionWords: Record<string, [string, string]> = {
  all: ["Full access", "وصول كامل"],
  read: ["View", "عرض"],
  manage: ["Manage", "إدارة"],
  delete: ["Permanently delete", "حذف نهائي"],
  access_customer_data: ["Customer data, with approval", "بيانات العميل بعد موافقته"],
};

/** One line per area, such as "Billing: View, Manage", instead of a wall of permission codes. */
export function permissionSummary(keys: string[], locale: string) {
  const index = locale === "ar" ? 1 : 0;
  const areas = new Map<string, { key: string; label: string }[]>();
  for (const key of keys) {
    const at = key.indexOf(".");
    const area = key.slice(0, at);
    areas.set(area, [...(areas.get(area) ?? []), { key, label: permissionWords[key.slice(at + 1)]?.[index] ?? key }]);
  }
  const rank = (key: string) => (key.endsWith(".read") ? 0 : 1);
  return [...areas].map(([area, items]) => ({
    area: permissionAreas[area]?.[index] ?? area,
    items: items.sort((a, b) => rank(a.key) - rank(b.key)),
  }));
}
