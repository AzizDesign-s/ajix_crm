import { z } from "zod";
const source = z.enum([
  "meta",
  "facebook",
  "instagram",
  "google",
  "bing",
  "linkedin",
  "tiktok",
  "newsletter",
  "direct",
  "referral",
  "other",
  "unattributed",
]);
const medium = z.enum([
  "paid_click",
  "paid_social",
  "paid_search",
  "organic",
  "organic_search",
  "organic_social",
  "email",
  "referral",
  "direct",
  "other",
  "unattributed",
]);
export const attributionSummary = z
  .object({
    from_day: z.iso.date(),
    to_day: z.iso.date(),
    truncated: z.boolean(),
    rows: z
      .array(z.object({ source, medium, count: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict())
      .max(25),
  })
  .strict();
export function attributionVisibleTotal(rows: readonly { count: number }[]) {
  return rows.reduce((sum, row) => sum + row.count, 0);
}
export function attributionCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const direct = t("Direct", "مباشر"),
    referral = t("Referral", "إحالة"),
    other = t("Other", "أخرى"),
    unattributed = t("Not tagged", "غير موسوم");
  return {
    title: t("UTM attribution", "إسناد UTM"),
    back: t("Back to campaigns", "العودة إلى الحملات"),
    description: t(
      "Counts of leads you can access created over the last 30 UTC dates. These are CRM tags, not verified ad-platform performance.",
      "أعداد العملاء المحتملين الذين يمكنك الوصول إليهم والمنشأين خلال آخر 30 يومًا بالتوقيت العالمي. هذه وسوم CRM وليست أداءً متحققًا من منصة إعلانية.",
    ),
    hint: t(
      "Only recognized categories are shown. Other values are grouped to protect private links and personal information.",
      "تظهر الفئات المعروفة فقط. تُجمع القيم الأخرى لحماية الروابط الخاصة والمعلومات الشخصية.",
    ),
    singleSnapshot: t(
      "One current recorded source and medium per lead. This is not multi-touch attribution.",
      "مصدر ووسيط مسجلان حاليًا لكل عميل محتمل. هذا ليس إسنادًا متعدد اللمسات.",
    ),
    total: t("Total leads in period", "إجمالي العملاء المحتملين في الفترة"),
    subtotal: t("Leads in displayed groups", "العملاء المحتملون في المجموعات المعروضة"),
    tagged: t("Leads with a tracked link", "عملاء محتملون برابط متتبع"),
    taggedHint: t("A UTM source was recorded", "سُجّل لهم مصدر UTM"),
    chart: t("Where tracked leads come from", "من أين يأتي العملاء المحتملون المتتبعون"),
    table: t("Source and medium", "المصدر والوسيط"),
    source: t("UTM source", "مصدر UTM"),
    medium: t("UTM medium", "وسيط UTM"),
    leads: t("Lead count", "عدد العملاء المحتملين"),
    unavailable: t(
      "UTM attribution is unavailable for your current access.",
      "إسناد UTM غير متاح ضمن صلاحياتك الحالية.",
    ),
    empty: t("No accessible leads in this period.", "لا توجد سجلات عملاء محتملين متاحة في هذه الفترة."),
    incomplete: t(
      "Showing the 25 largest groups. Smaller groups are not shown.",
      "تظهر أكبر 25 مجموعة فقط. لا تظهر المجموعات الأصغر.",
    ),
    sources: {
      meta: t("Meta", "ميتا"),
      facebook: t("Facebook", "فيسبوك"),
      instagram: t("Instagram", "إنستغرام"),
      google: t("Google", "جوجل"),
      bing: t("Bing", "بينغ"),
      linkedin: t("LinkedIn", "لينكدإن"),
      tiktok: t("TikTok", "تيك توك"),
      newsletter: t("Newsletter", "نشرة بريدية"),
      direct,
      referral,
      other,
      unattributed,
    },
    media: {
      paid_click: t("Paid click (CPC/PPC)", "نقرة مدفوعة (CPC/PPC)"),
      paid_social: t("Paid social", "تواصل اجتماعي مدفوع"),
      paid_search: t("Paid search", "بحث مدفوع"),
      organic: t("Organic (unspecified)", "عضوي (غير محدد)"),
      organic_search: t("Organic search", "بحث عضوي"),
      organic_social: t("Organic social", "تواصل اجتماعي عضوي"),
      email: t("Email", "بريد إلكتروني"),
      direct,
      referral,
      other,
      unattributed,
    },
  };
}
