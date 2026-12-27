import { z } from "zod";
export const productUpdateKind = z.enum(["general", "maintenance", "subscription", "feature"]);
export const productUpdatesSchema = z
  .array(
    z
      .object({
        id: z.uuid(),
        title: z.string().max(160),
        body: z.string().max(5000),
        kind: productUpdateKind,
        audience: z.enum(["global", "organization"]),
        starts_at: z.iso.datetime({ offset: true }),
        ends_at: z.iso.datetime({ offset: true }).nullable(),
        truncated: z.boolean(),
      })
      .strict(),
  )
  .max(21);
export function productUpdatesCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    title: t("Product updates", "تحديثات المنتج"),
    description: t(
      "Current product, maintenance and subscription announcements for this workspace.",
      "إعلانات المنتج والصيانة والاشتراك الحالية لمساحة العمل هذه.",
    ),
    authored: t(
      "Announcements are shown in the language they were published in. Expired announcements are not shown.",
      "تظهر الإعلانات باللغة التي نُشرت بها، ولا تظهر الإعلانات المنتهية.",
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
