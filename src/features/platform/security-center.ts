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
        aal2: "المستوى الثاني (AAL2)",
        aal1: "المستوى الأول (AAL1)",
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
          "لا يعرض هذا المركز الجلسات الأخرى أو الأجهزة أو محاولات الدخول الفاشلة أو نسبة تفعيل التحقق بخطوتين. لا يغيّر أي سياسة أمان.",
      }
    : {
        title: "Security Center",
        intro: "Review your current session security and open the platform audit trail.",
        assurance: "Current session assurance",
        assuranceDescription: "This describes only your current session, not MFA enrollment across your team.",
        aal2: "Level 2 (AAL2)",
        aal1: "Level 1 (AAL1)",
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
          "Other sessions, devices, failed sign-ins, and team-wide MFA adoption are not shown here. This page does not change any security policy.",
      };
}
