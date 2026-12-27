import { z } from "zod";
import { builderDatasets, customReportDefinition } from "./workspace-custom-report-builder-model";
const definition = z
  .object({
    id: z.uuid(),
    name: z.string().min(1).max(50),
    dataset: builderDatasets,
    metrics: z
      .array(z.enum(["count", "total", "completed", "overdue", "converted", "won"]))
      .min(1)
      .max(3),
    start_date: z.iso.date(),
    end_date: z.iso.date(),
    created_at: z.string(),
  })
  .strict()
  .refine((d) =>
    Boolean(customReportDefinition({ dataset: d.dataset, metric: d.metrics, from: d.start_date, to: d.end_date }).run),
  );
export const builderDefinitions = z.array(definition).max(10);
export const builderDefinitionId = z.uuid();
export type BuilderDefinition = z.infer<typeof definition>;
export function builderDefinitionCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    title: t("My builder reports", "تقاريري المخصصة"),
    description: t(
      "Only you can open these saved definitions. Definitions store settings only; opt-in scheduled counts are stored separately.",
      "يمكنك وحدك فتح هذه التعريفات المحفوظة. تُحفظ الإعدادات فقط في التعريفات؛ وتحفظ الأعداد المجدولة الاختيارية بشكل منفصل.",
    ),
    noDefinitions: t("No builder reports saved.", "لا توجد تقارير مخصصة محفوظة."),
    name: t("Report name", "اسم التقرير"),
    save: t("Save definition", "حفظ التعريف"),
    open: t("Open", "فتح"),
    renamed: t("Report renamed.", "تمت إعادة تسمية التقرير."),
    deleted: t("Report removed.", "تمت إزالة التقرير."),
    saved: t("Definition saved.", "تم حفظ التعريف."),
    limit: t("You can save up to 10 builder reports per workspace.", "يمكنك حفظ ما يصل إلى 10 تقارير في كل مساحة عمل."),
    unavailable: t("Saved builder reports are unavailable.", "التقارير المخصصة المحفوظة غير متاحة."),
    missing: t(
      "This saved definition is unavailable in your workspace.",
      "هذا التعريف المحفوظ غير متاح في مساحة عملك.",
    ),
    rename: t("Rename", "إعادة التسمية"),
    remove: t("Remove", "إزالة"),
    cancel: t("Cancel", "إلغاء"),
    confirm: t(
      "Remove this saved definition? This does not change report data.",
      "هل تريد إزالة هذا التعريف المحفوظ؟ لن تتغير بيانات التقرير.",
    ),
    failed: t("The definition could not be changed.", "تعذر تعديل التعريف."),
  };
}
