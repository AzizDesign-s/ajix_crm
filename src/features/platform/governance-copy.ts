const copy = {
  en: {
    metadataExport: "Download workspace summary CSV",
    metadataNote:
      "A list of up to 1,000 workspaces with their basic details. It holds no customer records and is not a backup.",
    metadataMfa: "Verify two-step sign-in to download the workspace summary.",
    title: "Data and retention",
    intro:
      "See how long each departing customer’s data is kept, download reports, and read how backups work. This page never deletes anything.",
    security: "Security & Audit",
    review: "Customers who are leaving",
    reviewNote:
      "Only customers in offboarding are listed. When a date is reached, review it with the customer. A reached date is a reminder, not permission to delete.",
    workspace: "Workspace",
    deadline: "Retention deadline (UTC)",
    state: "Review status",
    all: "All workspaces in offboarding",
    due: "Deadline reached",
    soon: "Deadline in the next 30 days",
    scheduled: "Deadline more than 30 days away",
    missing: "No verified deadline",
    empty: "No workspaces are in offboarding.",
    noMatches: "No workspaces match this filter.",
    error: "The retention queue could not be loaded.",
    retry: "Try again",
    first: "First page",
    exports: "Available reports",
    exportsNote:
      "These reports cover platform analytics, package prices, or the workspace catalog. Each requires its own permission.",
    analytics: "Open Analytics report",
    packages: "Open package catalog",
    noReports: "No reports are available with your current permissions.",
    recovery: "Backups & restore",
    notVerified: "Kept outside this CRM",
    recoveryNote:
      "Backups are made by your database and file storage provider, not by this page, so AJIX CRM cannot show whether the last one worked. Check them in the provider account, and test a restore on a separate copy before you need one.",
  },
  ar: {
    metadataExport:
      "\u062a\u0646\u0632\u064a\u0644 \u0645\u0644\u062e\u0635 \u0645\u0633\u0627\u062d\u0627\u062a \u0627\u0644\u0639\u0645\u0644 \u0628\u0635\u064a\u063a\u0629 CSV",
    metadataNote:
      "قائمة بما يصل إلى 1000 مساحة عمل مع بياناتها الأساسية. لا تحتوي على سجلات العملاء وليست نسخة احتياطية.",
    metadataMfa: "أكمل التحقق بخطوتين لتنزيل ملخص مساحات العمل.",
    title: "البيانات ومدة الاحتفاظ بها",
    intro:
      "اطلع على مدة الاحتفاظ ببيانات كل عميل مغادر، ونزّل التقارير، واعرف كيف تعمل النسخ الاحتياطية. لا تحذف هذه الصفحة أي شيء.",
    security: "\u0627\u0644\u0623\u0645\u0627\u0646 \u0648\u0627\u0644\u062a\u062f\u0642\u064a\u0642",
    review: "العملاء المغادرون",
    reviewNote: "يظهر هنا العملاء قيد إنهاء الخدمة فقط. عند بلوغ التاريخ راجعه مع العميل. لا يُحذف شيء تلقائيًا.",
    workspace: "\u0645\u0633\u0627\u062d\u0629 \u0627\u0644\u0639\u0645\u0644",
    deadline:
      "\u0645\u0648\u0639\u062f \u0627\u0646\u062a\u0647\u0627\u0621 \u0627\u0644\u0627\u062d\u062a\u0641\u0627\u0638 (UTC)",
    state: "\u062d\u0627\u0644\u0629 \u0627\u0644\u0645\u0631\u0627\u062c\u0639\u0629",
    all: "\u0643\u0644 \u0645\u0633\u0627\u062d\u0627\u062a \u0627\u0644\u0639\u0645\u0644 \u0642\u064a\u062f \u0625\u0646\u0647\u0627\u0621 \u0627\u0644\u062e\u062f\u0645\u0629",
    due: "\u0628\u0644\u063a \u0645\u0648\u0639\u062f \u0627\u0644\u0645\u0631\u0627\u062c\u0639\u0629",
    soon: "الموعد خلال الثلاثين يومًا القادمة",
    scheduled: "الموعد بعد أكثر من 30 يومًا",
    missing: "\u0644\u0627 \u064a\u0648\u062c\u062f \u0645\u0648\u0639\u062f \u0645\u0648\u062b\u0642",
    empty:
      "\u0644\u0627 \u062a\u0648\u062c\u062f \u0645\u0633\u0627\u062d\u0627\u062a \u0639\u0645\u0644 \u0642\u064a\u062f \u0625\u0646\u0647\u0627\u0621 \u0627\u0644\u062e\u062f\u0645\u0629.",
    noMatches:
      "\u0644\u0627 \u062a\u0648\u062c\u062f \u0645\u0633\u0627\u062d\u0627\u062a \u0639\u0645\u0644 \u062a\u0637\u0627\u0628\u0642 \u0647\u0630\u0627 \u0627\u0644\u0641\u0644\u062a\u0631.",
    error:
      "\u062a\u0639\u0630\u0631 \u062a\u062d\u0645\u064a\u0644 \u0642\u0627\u0626\u0645\u0629 \u0645\u0631\u0627\u062c\u0639\u0629 \u0627\u0644\u0627\u062d\u062a\u0641\u0627\u0638.",
    retry: "\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629",
    first: "\u0627\u0644\u0635\u0641\u062d\u0629 \u0627\u0644\u0623\u0648\u0644\u0649",
    exports: "\u0627\u0644\u062a\u0642\u0627\u0631\u064a\u0631 \u0627\u0644\u0645\u062a\u0627\u062d\u0629",
    exportsNote:
      "\u062a\u063a\u0637\u064a \u0647\u0630\u0647 \u0627\u0644\u062a\u0642\u0627\u0631\u064a\u0631 \u062a\u062d\u0644\u064a\u0644\u0627\u062a \u0627\u0644\u0645\u0646\u0635\u0629 \u0623\u0648 \u0623\u0633\u0639\u0627\u0631 \u0627\u0644\u0628\u0627\u0642\u0627\u062a \u0623\u0648 \u062f\u0644\u064a\u0644 \u0645\u0633\u0627\u062d\u0627\u062a \u0627\u0644\u0639\u0645\u0644. \u064a\u062a\u0637\u0644\u0628 \u0643\u0644 \u062a\u0642\u0631\u064a\u0631 \u0635\u0644\u0627\u062d\u064a\u0629 \u0645\u0633\u062a\u0642\u0644\u0629.",
    analytics:
      "\u0641\u062a\u062d \u062a\u0642\u0631\u064a\u0631 \u0627\u0644\u062a\u062d\u0644\u064a\u0644\u0627\u062a",
    packages: "\u0641\u062a\u062d \u062f\u0644\u064a\u0644 \u0627\u0644\u0628\u0627\u0642\u0627\u062a",
    noReports:
      "\u0644\u0627 \u062a\u0648\u062c\u062f \u062a\u0642\u0627\u0631\u064a\u0631 \u0645\u062a\u0627\u062d\u0629 \u0628\u0635\u0644\u0627\u062d\u064a\u0627\u062a\u0643 \u0627\u0644\u062d\u0627\u0644\u064a\u0629.",
    recovery:
      "\u0627\u0644\u0646\u0633\u062e \u0627\u0644\u0627\u062d\u062a\u064a\u0627\u0637\u064a \u0648\u0627\u0644\u0627\u0633\u062a\u0639\u0627\u062f\u0629",
    notVerified: "تُدار خارج هذا النظام",
    recoveryNote:
      "ينشئ مزود قاعدة البيانات وتخزين الملفات النسخ الاحتياطية وليس هذه الصفحة، لذلك لا يستطيع AJIX CRM عرض حالة آخر نسخة. راجعها في حساب المزود، وجرّب الاستعادة على نسخة منفصلة قبل أن تحتاج إليها.",
  },
};

export function governanceCopy(locale: string) {
  return locale === "ar" ? copy.ar : copy.en;
}
