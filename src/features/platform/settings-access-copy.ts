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
        mfaOn: "المصادقة متعددة العوامل مطلوبة",
        mfaOff: "المصادقة متعددة العوامل غير مطلوبة",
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
        mfaOn: "MFA required",
        mfaOff: "MFA not required",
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
