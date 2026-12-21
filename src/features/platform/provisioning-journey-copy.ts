export const provisioningJourney = (locale: string) =>
  locale === "ar"
    ? {
        title: "مسار إعداد المؤسسة",
        stages: ["انشر باقة", "أنشئ المؤسسة واختر اشتراكها", "أرسل دعوة المالك أو شارك الرابط", "أكمل التسليم"],
        packageLink: "الباقات والأسعار",
        newWorkspace: "إعداد مؤسسة جديدة",
        subscriptionIntro:
          "يُنشأ الاشتراك الأول أثناء إعداد المؤسسة. لإدارة اشتراك قائم أو بدء اشتراك آخر بعد انتهائه، افتح صفحة اشتراك المؤسسة.",
        options: "اختر طريقة تسليم دعوة المالك. كلا الخيارين ينشئ المؤسسة واشتراكها الأول.",
        createEmail: "إنشاء وإرسال الدعوة",
        createLink: "إنشاء المؤسسة مع رابط الدعوة فقط",
        link: "أُنشئ رابط الدعوة. لم يُرسل بريد إلكتروني.",
        sent: "قبَل مزوّد البريد رسالة الدعوة للإرسال. لم يُؤكّد وصولها أو قبول الدعوة بعد.",
        not_configured: "البريد غير مهيأ. شارك رابط الدعوة مع المالك بطريقة آمنة.",
        failed: "تعذّر إرسال الدعوة. شارك الرابط أو أرسل دعوة بديلة من قسم الإعداد.",
        openOnboarding: "متابعة الإعداد",
        retry: "إدارة الدعوة وإعادة الإرسال",
        ownerEmail: "بريد المالك الإلكتروني",
        replacement: "إرسال دعوة بديلة",
        replacementHelp: "إرسال دعوة بديلة إلى العنوان نفسه يُبطل الرابط المعلّق السابق.",
      }
    : {
        title: "Organization setup path",
        stages: [
          "Publish a package",
          "Create the organization and choose its subscription",
          "Email or share the owner invitation",
          "Complete handover",
        ],
        packageLink: "Packages & Pricing",
        newWorkspace: "Set up a new organization",
        subscriptionIntro:
          "The first subscription is created during organization setup. To manage a subscription or start another after it ends, open the organization’s subscription page.",
        options:
          "Choose how to deliver the owner invitation. Both options create the organization and its first subscription.",
        createEmail: "Create and send invitation",
        createLink: "Create with invite link only",
        link: "Invite link created. No email was sent.",
        sent: "The email provider accepted the invitation for sending. Inbox delivery and invitation acceptance aren’t confirmed yet.",
        not_configured: "Email isn’t configured. You can share the invite link privately with the owner.",
        failed: "Email could not be sent. Share the link privately or send a replacement from Onboarding.",
        openOnboarding: "Continue to onboarding",
        retry: "Manage invitation and retry",
        ownerEmail: "Owner email",
        replacement: "Send replacement invitation",
        replacementHelp: "Sending a replacement to the same address invalidates its previous pending link.",
      };
