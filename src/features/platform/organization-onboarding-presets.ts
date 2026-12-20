export const onboardingPresets = {
  workspace_ready: {
    en: {
      title: "Workspace readiness",
      tasks: [
        "Verify workspace details and regional settings",
        "Review package and enabled modules",
        "Confirm the organization admin can sign in",
      ],
    },
    ar: {
      title: "جاهزية مساحة العمل",
      tasks: [
        "تحقق من تفاصيل مساحة العمل والإعدادات الإقليمية",
        "راجع الباقة والوحدات المفعّلة",
        "تأكد من أن مسؤول المؤسسة يستطيع تسجيل الدخول",
      ],
    },
  },
  admin_handover: {
    en: {
      title: "Admin handover",
      tasks: [
        "Review administrator roles with the customer",
        "Confirm the customer knows how to request support",
        "Review outstanding items before handover",
      ],
    },
    ar: {
      title: "تسليم الإدارة",
      tasks: [
        "راجع أدوار الإدارة مع العميل",
        "تأكد من أن العميل يعرف كيفية طلب الدعم",
        "راجع البنود المتبقية قبل التسليم",
      ],
    },
  },
} as const;

export type OnboardingPresetKey = keyof typeof onboardingPresets;
export const onboardingPresetKeys = ["workspace_ready", "admin_handover"] as const;

export function parseOnboardingPreset(value: unknown) {
  return onboardingPresetKeys.find((key) => key === value);
}
