export type SettingsWorkspaceId =
  | "overview"
  | "general"
  | "branding"
  | "regional"
  | "business"
  | "advanced"
  | "users"
  | "roles"
  | "security"
  | "profile"
  | "appearance"
  | "notifications";

export type SettingsWorkspaceLink = { key: SettingsWorkspaceId; label: string; href: string; keywords?: string };
export type SettingsWorkspaceGroup = {
  key: "platform" | "people" | "personal";
  label: string;
  links: SettingsWorkspaceLink[];
};

const normalized = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ـ/g, "").trim();

export function filterSettingsWorkspace(links: SettingsWorkspaceLink[], text: string) {
  const terms = normalized(text).split(/\s+/u).filter(Boolean);
  if (!terms.length) return [];
  return links.filter(({ label, keywords }) => {
    const candidate = normalized(label + " " + (keywords ?? ""));
    return terms.every((term) => candidate.includes(term));
  });
}

export function settingsWorkspaceCopy(locale: string) {
  return locale === "ar"
    ? {
        overview: "جميع الإعدادات",
        back: "العودة إلى جميع الإعدادات",
        personalTitle: "حسابك",
        platformTitle: "إعداد المنصة",
        peopleTitle: "الفريق والوصول",
        explain: {
          overview: "تصفح جميع الإعدادات.",
          profile: "غيّر اسم العرض أو الصورة الشخصية.",
          appearance: "اختر المظهر والحركة والتباين.",
          notifications: "حدد الإشعارات التي تود استلامها.",
          general: "اسم المنصة وتفاصيل الشركة وروابط السياسات.",
          branding: "الشعار وألوان المنصة.",
          regional: "اللغة والعملة والمنطقة الزمنية لمساحات العمل الجديدة.",
          business: "شروط الدفع الافتراضية للفواتير الجديدة.",
          advanced: "مراجعة ميزات المنصة والتكاملات.",
          users: "إدارة حسابات فريق المنصة ودعواتهم.",
          roles: "مراجعة الأدوار والأذونات.",
          security: "أمان الحساب وسجل التدقيق.",
        },
        search: "البحث في الإعدادات",
        noMatches: "لا توجد إعدادات مطابقة.",
        clear: "مسح البحث",
        platform: "هوية المنصة والعلامة التجارية والإعدادات الافتراضية.",
        people: "حسابات فريق المنصة وأدواره وضوابط الوصول.",
        personal: "ملفك الشخصي والمظهر وتفضيلات الإشعارات.",
        keywords: {
          overview: "البدء دليل الفئات overview start",
          profile: "الصورة الاسم الحساب avatar photo picture account",
          branding: "الشعار اللون الهوية logo color name",
          appearance: "اللون المظهر داكن فاتح حركة theme dark light motion",
          security: "المصادقة كلمة المرور التحقق الثنائي MFA security",
          general: "هوية الاسم الشركة الموقع company name links",
          regional: "اللغة المنطقة العملة المنطقة الزمنية language time zone currency",
          business: "الفواتير شروط الدفع invoice terms billing",
          users: "الدعوات الموظفون الأعضاء users employees invites",
          roles: "الأمان الأذونات الوصول permissions roles access",
          notifications: "البريد التنبيهات التفضيلات alerts notifications email",
          advanced: "المزايا التهيئة التكاملات features configuration integrations",
        },
      }
    : {
        overview: "All settings",
        back: "Back to all settings",
        personalTitle: "Your account",
        platformTitle: "Platform setup",
        peopleTitle: "Team & access",
        explain: {
          overview: "Browse every setting available to you.",
          profile: "Change your display name and profile photo.",
          appearance: "Choose your theme, motion, and contrast.",
          notifications: "Choose which notifications you receive.",
          general: "Product name, company details, and policy links.",
          branding: "Platform logo and colors.",
          regional: "Language, currency, and time zone for new workspaces.",
          business: "Default payment terms for new invoices.",
          advanced: "Review feature flags and integrations.",
          users: "Manage platform team accounts and invitations.",
          roles: "Review roles and who can do what.",
          security: "Account security and audit history.",
        },
        search: "Search settings",
        noMatches: "No matching settings.",
        clear: "Clear search",
        platform: "Platform identity, branding, and organization defaults.",
        people: "Platform staff accounts, roles, and access controls.",
        personal: "Your profile, appearance, and notification preferences.",
        keywords: {
          overview: "start guide categories",
          profile: "avatar photo picture name email account",
          branding: "logo color brand identity",
          appearance: "theme dark light mode motion contrast accessibility",
          security: "authentication password two factor mfa audit",
          general: "identity company name website legal policy",
          regional: "language time zone locale currency",
          business: "invoice payment billing terms",
          users: "staff employee invite user accounts",
          roles: "security permissions access roles",
          notifications: "alerts preferences digest email",
          advanced: "feature flags configuration integrations",
        },
      };
}
