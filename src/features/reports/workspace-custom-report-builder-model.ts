import { z } from "zod";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { workspaceReportRange } from "./workspace-report-range-model";
export const datasets = {
  leads: ["count"],
  activities: ["total", "completed", "overdue"],
  deals: ["count"],
  quotation_approvals: ["count"],
  contacts_directory: ["count"],
  companies_directory: ["count"],
  leads_source: ["count", "converted"],
  leads_owner: ["count", "converted"],
  deals_stage: ["count"],
  deals_owner: ["count", "won"],
  products_status: ["count"],
} as const;
export const groupedDatasets = [
  "leads_source",
  "leads_owner",
  "deals_stage",
  "deals_owner",
  "products_status",
] as const;
export type GroupedDataset = (typeof groupedDatasets)[number];
const groupedFields: Record<GroupedDataset, { permission: string; entity: string; fields: readonly string[] }> = {
  leads_source: {
    permission: "leads.read",
    entity: "lead",
    fields: ["source_id", "source", "source_key", "source_name", "converted_at"],
  },
  leads_owner: { permission: "leads.read", entity: "lead", fields: ["owner_id", "converted_at"] },
  deals_stage: { permission: "deals.read", entity: "deal", fields: ["stage_id", "status"] },
  deals_owner: { permission: "deals.read", entity: "deal", fields: ["owner_id", "status"] },
  products_status: { permission: "products.read", entity: "product", fields: ["status"] },
};
/** Groups by people also need employee names to be visible. */
export function canShowGroupedBuilder(ctx: WorkspaceContext, dataset: GroupedDataset) {
  const { permission, entity, fields } = groupedFields[dataset];
  return (
    can(ctx, "reports.read") &&
    can(ctx, permission) &&
    ["created_at", ...fields].every((field) => fieldAccess(ctx, entity, field) !== "hidden") &&
    (!dataset.endsWith("_owner") ||
      ["profile", "employee"].every((name) => fieldAccess(ctx, name, "full_name") !== "hidden"))
  );
}
export const productStatus = z.enum(["active", "inactive"]);
export const builderDatasets = z.enum([
  "leads",
  "activities",
  "deals",
  "quotation_approvals",
  "contacts_directory",
  "companies_directory",
  ...groupedDatasets,
]);
export const directoryStatus = z.enum(["active", "archived"]);
export function canShowDirectoryBuilder(ctx: WorkspaceContext, module: "contacts" | "companies") {
  return (
    can(ctx, "reports.read") &&
    can(ctx, module === "contacts" ? "contacts.read" : "companies.read") &&
    ["id", "archived_at", "created_at"].every(
      (field) => fieldAccess(ctx, module === "contacts" ? "contact" : "company", field) !== "hidden",
    )
  );
}
const dealStatus = z.enum(["open", "won", "lost"]);
export const quotationApprovalStatus = z.enum([
  "draft",
  "pending_approval",
  "changes_requested",
  "approved",
  "rejected",
]);
export function canShowQuotationApprovalBuilder(ctx: WorkspaceContext) {
  return (
    can(ctx, "reports.read") &&
    can(ctx, "quotations.read") &&
    ["internal_status", "status", "approval_status", "created_at"].every(
      (field) => fieldAccess(ctx, "quotation", field) !== "hidden",
    )
  );
}
export type Dataset = keyof typeof datasets;
export type Metric = (typeof datasets)[Dataset][number];
export const builderPath = "/app/reports/builder";
type Query = Record<string, string | string[] | undefined>;
export function customReportDefinition(q: Query): {
  dataset: Dataset;
  attempted: boolean;
  run: { metrics: Metric[]; start: string; end: string } | null;
} {
  const selected = builderDatasets.safeParse(q.dataset).data ?? "leads";
  const attempted = q.from !== undefined || q.to !== undefined || q.metric !== undefined;
  const allowed: readonly Metric[] = datasets[selected];
  const measures = typeof q.metric === "string" ? [q.metric] : q.metric;
  if (!attempted) return { dataset: selected, attempted: false, run: null };
  if (
    q.dataset !== selected ||
    !measures?.length ||
    measures.length > allowed.length ||
    new Set(measures).size !== measures.length ||
    measures.some((m) => !allowed.includes(m as Metric))
  )
    return { dataset: selected, attempted: true, run: null };
  const dates = workspaceReportRange({ range: "custom", from: q.from, to: q.to }, "activities");
  if (!dates || dates.kind !== "custom") return { dataset: selected, attempted: true, run: null };
  return {
    dataset: selected,
    attempted: true,
    run: { metrics: measures as Metric[], start: dates.startDate, end: dates.endDate },
  };
}
export function parseCustomReportRows(data: unknown, metrics: readonly Metric[], dataset?: Dataset) {
  const schema = z
    .object({
      truncated: z.boolean(),
      rows: z
        .array(
          z
            .object({
              label: z.string().min(1).max(250),
              values: z.record(z.string(), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
            })
            .strict(),
        )
        .max(50),
    })
    .strict();
  const result = schema.safeParse(data);
  if (
    !result.success ||
    result.data.rows.some(
      (r) =>
        (dataset === "deals" && !dealStatus.safeParse(r.label).success) ||
        (dataset === "quotation_approvals" && !quotationApprovalStatus.safeParse(r.label).success) ||
        (dataset === "products_status" && !productStatus.safeParse(r.label).success) ||
        ((dataset === "contacts_directory" || dataset === "companies_directory") &&
          !directoryStatus.safeParse(r.label).success) ||
        Object.keys(r.values).length !== metrics.length ||
        metrics.some((m) => !Object.hasOwn(r.values, m)),
    )
  )
    return null;
  return result.data;
}
export const BUILDER_CHART_LIMIT = 12;

export function builderChartRows(
  rows: readonly { label: string; values: Record<string, number> }[],
  metrics: readonly Metric[],
  label: (value: string) => string,
) {
  return rows.slice(0, BUILDER_CHART_LIMIT).map((row) => ({
    group: label(row.label),
    ...Object.fromEntries(metrics.map((metric) => [metric, row.values[metric]!])),
  }));
}

export function builderCopy(locale: string) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return {
    title: t("Custom report builder", "منشئ التقارير المخصصة"),
    back: t("Back to reports", "العودة إلى التقارير"),
    description: t(
      "Choose a dataset, counts, and up to 365 calendar dates (UTC). Only records you can access contribute.",
      "اختر مجموعة بيانات ومؤشرات عددية ونطاقًا حتى 365 يومًا بالتوقيت العالمي. تُحتسب السجلات التي يمكنك الوصول إليها فقط.",
    ),
    quotationCount: t("Quotation count", "عدد عروض الأسعار"),
    quotationApprovalHint: t(
      "Counts reflect the current internal approval status of quotations created in the selected UTC dates, not approvals performed in that period. Customer responses and financial amounts are not included.",
      "تعكس الأعداد حالة الموافقة الداخلية الحالية لعروض الأسعار المنشأة خلال التواريخ المحددة بالتوقيت العالمي المنسق، وليس الموافقات التي تمت خلالها. لا تشمل ردود العملاء أو المبالغ المالية.",
    ),
    quotationApprovalStatuses: {
      draft: t("Draft", "مسودة"),
      pending_approval: t("Pending approval", "بانتظار الموافقة"),
      changes_requested: t("Changes requested", "تعديلات مطلوبة"),
      approved: t("Approved", "معتمد"),
      rejected: t("Rejected", "مرفوض"),
    },
    dealCount: t("Deal count", "عدد الصفقات"),
    chartTitle: t("Report chart", "مخطط التقرير"),
    chartLimit: t(
      "The chart shows the first 12 loaded groups. See the table for all loaded groups.",
      "يعرض المخطط أول 12 مجموعة محملة. راجع الجدول لجميع المجموعات المحملة.",
    ),
    dealsHint: t(
      "Counts reflect current deal status for deals created in the selected dates.",
      "تعكس الأعداد الحالة الحالية للصفقات التي أُنشئت خلال التواريخ المحددة.",
    ),
    dealStatuses: { open: t("Open", "مفتوحة"), won: t("Won", "ناجحة"), lost: t("Lost", "خاسرة") },
    contactsCount: t("Contact count", "عدد جهات الاتصال"),
    companiesCount: t("Company count", "عدد الشركات"),
    directoryHint: t(
      "Counts reflect current active or archived records created in the selected UTC dates. Deleted records are excluded.",
      "تعكس الأعداد السجلات النشطة أو المؤرشفة حالياً التي أُنشئت خلال التواريخ المحددة بالتوقيت العالمي. تُستبعد السجلات المحذوفة.",
    ),
    directoryStatuses: { active: t("Active", "نشطة"), archived: t("Archived", "مؤرشفة") },
    productCount: t("Product and service count", "عدد المنتجات والخدمات"),
    groupedHint: t(
      "Counts records created in the selected UTC dates, grouped by their current value. A dash means none is set.",
      "تُحتسب السجلات المنشأة خلال التواريخ المحددة بالتوقيت العالمي، مجمعة حسب قيمتها الحالية. تعني الشرطة عدم وجود قيمة.",
    ),
    productStatuses: { active: t("Active", "نشط"), inactive: t("Inactive", "غير نشط") },
    datasets: {
      leads_source: t("Leads by source", "العملاء المحتملون حسب المصدر"),
      leads_owner: t("Leads by employee", "العملاء المحتملون حسب الموظف"),
      deals_stage: t("Deals by pipeline stage", "الصفقات حسب مرحلة المسار"),
      deals_owner: t("Deals by employee", "الصفقات حسب الموظف"),
      products_status: t("Products and services by status", "المنتجات والخدمات حسب الحالة"),
      contacts_directory: t("Contacts by directory status", "جهات الاتصال حسب حالة الدليل"),
      companies_directory: t("Companies by directory status", "الشركات حسب حالة الدليل"),
      quotation_approvals: t("Quotations by approval status", "عروض الأسعار حسب حالة الموافقة"),
      deals: t("Deals by status", "الصفقات حسب الحالة"),
      leads: t("Leads by status", "العملاء المحتملون حسب الحالة"),
      activities: t("Activities by type", "الأنشطة حسب النوع"),
    },
    metrics: {
      converted: t("Converted leads", "العملاء المحوّلون"),
      won: t("Won deals", "الصفقات الناجحة"),
      count: t("Lead count", "عدد العملاء المحتملين"),
      total: t("Activity count", "عدد الأنشطة"),
      completed: t("Currently completed", "مكتملة حاليًا"),
      overdue: t("Currently overdue", "متأخرة حاليًا"),
    },
    dates: t("Record creation dates (UTC)", "تواريخ إنشاء السجلات (UTC)"),
    from: t("From", "من"),
    to: t("To", "إلى"),
    measures: t("Metrics to show", "المؤشرات المعروضة"),
    run: t("Run report", "تشغيل التقرير"),
    empty: t("No matching report groups.", "لا توجد مجموعات مطابقة للتقرير."),
    invalid: t(
      "Choose valid metrics and dates before running the report.",
      "اختر مؤشرات وتواريخ صالحة قبل تشغيل التقرير.",
    ),
    noAccess: t("You do not have access to these report metrics.", "ليس لديك إذن لعرض مؤشرات هذا التقرير."),
    failed: t("The report could not be loaded.", "تعذر تحميل التقرير."),
    limit: t("Showing the first 50 groups. Results are incomplete.", "يُعرض أول 50 مجموعة. النتائج غير كاملة."),
    hint: t(
      "Activity status and overdue counts reflect now, among records created in the selected dates.",
      "تعكس حالة الأنشطة وعدد المتأخر منها الحالة الحالية للسجلات المنشأة خلال التواريخ المحددة.",
    ),
    group: t("Group", "المجموعة"),
    results: t("Report results", "نتائج التقرير"),
  };
}

export function builderMetricCaption(copy: ReturnType<typeof builderCopy>, dataset: Dataset, metric: Metric) {
  return metric === "count" && dataset === "products_status"
    ? copy.productCount
    : metric === "count" && dataset.startsWith("deals")
      ? copy.dealCount
      : metric === "count" && dataset === "quotation_approvals"
        ? copy.quotationCount
        : metric === "count" && dataset === "contacts_directory"
          ? copy.contactsCount
          : metric === "count" && dataset === "companies_directory"
            ? copy.companiesCount
            : copy.metrics[metric];
}

/** The last 30 UTC days, filled in to save typing. Nothing runs until the person presses Run. */
export function suggestedBuilderDates(now = new Date()) {
  return {
    start: new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10),
    end: now.toISOString().slice(0, 10),
  };
}
