export function sessionSecurity(aal: unknown, mfaRequired: unknown) {
  return {
    assurance: aal === "aal2" ? "aal2" : aal === "aal1" ? "aal1" : "unknown",
    requirement: mfaRequired === true ? "required" : mfaRequired === false ? "optional" : "unknown",
  } as const;
}

export function securityCenterCopy(locale: string) {
  return locale === "ar"
    ? {
        title: "مركز الأمان",
        intro: "راجع أمان جلستك الحالية وانتقل إلى سجل تدقيق المنصة.",
        assurance: "مستوى أمان الجلسة الحالية",
        assuranceDescription: "هذا يصف الجلسة الحالية فقط، لا تسجيل المصادقة لجميع المستخدمين.",
        aal2: "تم التحقق بخطوتين",
        aal1: "كلمة المرور فقط",
        requirement: "التحقق بخطوتين لحسابك",
        requirementDescription: "هذا الإعداد يخص حسابك على المنصة، ولا يعبّر عن سياسة عامة.",
        required: "مطلوب لهذا الحساب",
        optional: "غير مطلوب لهذا الحساب",
        unknown: "غير متاح",
        audit: "سجل تدقيق المنصة",
        auditNote: "راجع الإجراءات المسجلة داخل المنصة. هذا ليس سجل محاولات تسجيل الدخول.",
        profile: "إعدادات أمان حسابي",
        limitations: "البيانات غير المتاحة هنا",
        limitationsNote:
          "لا تعرض هذه الصفحة جرد الأجهزة أو محاولات تسجيل الدخول الفاشلة أو تفعيل التحقق لدى الفريق. ولا تغيّر سياسة الأمان أو تلغي الجلسات.",
      }
    : {
        title: "Security Center",
        intro: "Review your current session security and open the platform audit trail.",
        assurance: "Current session assurance",
        assuranceDescription:
          "This describes only your current session, not who has turned on two-step sign-in across your team.",
        aal2: "Verified with two-step sign-in",
        aal1: "Password only",
        requirement: "Two-step verification for your account",
        requirementDescription: "This applies to your platform account, not a platform-wide policy.",
        required: "Required for this account",
        optional: "Not required for this account",
        unknown: "Unavailable",
        audit: "Platform audit log",
        auditNote: "Review recorded platform actions. This is not a sign-in activity log.",
        profile: "My account security",
        limitations: "What this page doesn't show",
        limitationsNote:
          "Device inventory, failed sign-ins, and how many people use two-step sign-in are not shown here. This page does not change security policy or revoke sessions.",
      };
}
