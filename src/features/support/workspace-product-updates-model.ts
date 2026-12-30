import { z } from "zod";
export const productUpdateKind = z.enum(["general", "maintenance", "subscription", "feature"]);
export const productUpdatesSchema = z
  .array(
    z
      .object({
        id: z.uuid(),
        title: z.string().max(160),
        body: z.string().max(5000),
        title_ar: z.string().max(160).nullish(),
        body_ar: z.string().max(5000).nullish(),
        kind: productUpdateKind,
        audience: z.enum(["global", "organization"]),
        starts_at: z.iso.datetime({ offset: true }),
        ends_at: z.iso.datetime({ offset: true }).nullable(),
        truncated: z.boolean(),
      })
      .strict(),
  )
  .max(21);
/** The Arabic text for Arabic readers when it was written, otherwise the English text. */
export function productUpdateText(
  row: { title: string; body: string; title_ar?: string | null; body_ar?: string | null },
  locale: string,
) {
  const ar = locale === "ar";
  return { title: (ar && row.title_ar) || row.title, body: (ar && row.body_ar) || row.body };
}

export function productUpdatesCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    title: t("Product updates", "تحديثات المنتج"),
    description: t(
      "Current product, maintenance and subscription announcements for this workspace.",
      "إعلانات المنتج والصيانة والاشتراك الحالية لمساحة العمل هذه.",
    ),
    authored: t(
      "Announcements without an Arabic text are shown in English. Expired announcements are not shown.",
      "تظهر الإعلانات التي لا يوجد لها نص عربي بالإنجليزية، ولا تظهر الإعلانات المنتهية.",
    ),
    all: t("All updates", "كل التحديثات"),
    empty: t("No current announcements here.", "لا توجد إعلانات حالية هنا."),
    failed: t("Product updates are currently unavailable.", "تحديثات المنتج غير متاحة حاليًا."),
    kinds: {
      general: t("General", "عام"),
      maintenance: t("Maintenance", "الصيانة"),
      subscription: t("Subscription", "الاشتراك"),
      feature: t("Feature", "ميزة"),
    },
    global: t("All workspaces", "كل مساحات العمل"),
    organization: t("This workspace", "مساحة العمل هذه"),
    starts: t("Visible from", "تاريخ بدء العرض"),
    ends: t("Visible until", "تاريخ انتهاء العرض"),
    previous: t("Previous", "السابق"),
    next: t("Next", "التالي"),
    pages: t("Update pages", "صفحات التحديثات"),
    back: t("Back to Help Center", "العودة إلى مركز المساعدة"),
    truncated: t("A portion of this announcement is shown.", "يُعرض جزء من هذا الإعلان."),
  };
}
