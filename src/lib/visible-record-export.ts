import { z } from "zod";
import { EXPORT_FORMATS } from "./export-format";
import { formatCurrency, formatDate } from "./utils";
import { MAX_WORKSPACE_EXPORT_ROWS } from "./workspace-export";

/** Visible-column exports for the lists other than leads, which has its own module. */
export type VisibleTable = "contacts" | "companies" | "deals" | "products";
type Row = Record<string, unknown>;
export type VisibleLabels = {
  owners: ReadonlyMap<string, string>;
  stages: ReadonlyMap<string, { name: string; probability: number }>;
  currency: string;
  timezone: string;
};
type Column = {
  select: readonly string[];
  /** Permission fields; hiding any of them blocks the column. */
  needs: readonly string[];
  label: [string, string];
  value?: (row: Row, locale: "en" | "ar", labels: VisibleLabels) => unknown;
};
const related = (row: Row, key: string, field: string) => (row[key] as Record<string, unknown> | null)?.[field] ?? "";
const money = (value: unknown, currency: unknown, locale: "en" | "ar") =>
  value !== null && value !== undefined && Number.isFinite(Number(value)) && /^[A-Z]{3}$/.test(String(currency))
    ? formatCurrency(Number(value), String(currency), locale)
    : "";
const NAME = ["full_name", "first_name", "last_name"];
const owner: Column = {
  select: ["owner_id"],
  needs: ["owner_id"],
  label: ["Owner", "المسؤول"],
  value: (row, _locale, labels) => labels.owners.get(String(row.owner_id)) ?? "",
};
const plain = (field: string, label: [string, string]): Column => ({ select: [field], needs: [field], label });
const words = (field: string, label: [string, string], values: Record<string, [string, string]>): Column => ({
  ...plain(field, label),
  value: (row, locale) => values[String(row[field])]?.[locale === "ar" ? 1 : 0] ?? row[field],
});

export const VISIBLE_EXPORT_COLUMNS: Record<VisibleTable, Record<string, Column>> = {
  contacts: {
    full_name: { select: ["full_name"], needs: NAME, label: ["Name", "الاسم"] },
    company_name: {
      select: ["companies(name)"],
      needs: ["company_id"],
      label: ["Company", "الشركة"],
      value: (row) => related(row, "companies", "name"),
    },
    email: plain("email", ["Email", "البريد الإلكتروني"]),
    phone: plain("phone", ["Phone", "الهاتف"]),
    owner_name: owner,
    created_at: plain("created_at", ["Created at", "تاريخ الإنشاء"]),
  },
  companies: {
    name: plain("name", ["Name", "الاسم"]),
    industry: plain("industry", ["Industry", "القطاع"]),
    segment: plain("segment", ["Segment", "الشريحة"]),
    size_range: plain("size_range", ["Size", "الحجم"]),
    annual_revenue: {
      ...plain("annual_revenue", ["Annual revenue", "الإيرادات السنوية"]),
      value: (row, locale, labels) => money(row.annual_revenue, labels.currency, locale),
    },
    owner_name: owner,
  },
  deals: {
    name: plain("name", ["Name", "الاسم"]),
    stage_name: {
      select: ["stage_id"],
      needs: ["stage_id"],
      label: ["Stage", "المرحلة"],
      value: (row, _locale, labels) => labels.stages.get(String(row.stage_id))?.name ?? "",
    },
    value: {
      select: ["value", "currency"],
      needs: ["value", "currency"],
      label: ["Value", "القيمة"],
      value: (row, locale) => money(row.value, row.currency, locale),
    },
    weighted: {
      select: ["value", "currency", "probability", "stage_id"],
      needs: ["value", "currency", "probability", "stage_id"],
      label: ["Weighted value", "القيمة المرجحة"],
      value: (row, locale, labels) =>
        money(
          Math.round(
            (Number(row.value) * Number(row.probability ?? labels.stages.get(String(row.stage_id))?.probability ?? 0)) /
              100,
          ),
          row.currency,
          locale,
        ),
    },
    expected_close_date: {
      ...plain("expected_close_date", ["Expected close", "تاريخ الإغلاق المتوقع"]),
      value: (row, locale, labels) =>
        row.expected_close_date ? formatDate(String(row.expected_close_date), locale, labels.timezone) : "",
    },
    owner_name: owner,
  },
  products: {
    name: plain("name", ["Name", "الاسم"]),
    sku: plain("sku", ["SKU", "رمز المنتج"]),
    item_type: words("item_type", ["Type", "النوع"], { product: ["Product", "منتج"], service: ["Service", "خدمة"] }),
    unit_price: {
      select: ["unit_price", "currency"],
      needs: ["unit_price", "currency"],
      label: ["Unit price", "سعر الوحدة"],
      value: (row, locale) => money(row.unit_price, row.currency, locale),
    },
    unit: plain("unit", ["Unit", "الوحدة"]),
    status: words("status", ["Status", "الحالة"], { active: ["Active", "نشط"], inactive: ["Inactive", "غير نشط"] }),
  },
};

export function exportableColumnKeys(table: string): ReadonlySet<string> | null {
  return Object.hasOwn(VISIBLE_EXPORT_COLUMNS, table)
    ? new Set(Object.keys(VISIBLE_EXPORT_COLUMNS[table as VisibleTable]))
    : null;
}

const payload = z.strictObject({
  expectedCount: z.number().int().min(1).max(MAX_WORKSPACE_EXPORT_ROWS),
  filters: z.string().max(8192),
  visibleColumns: z.array(z.string().max(40)).min(1).max(12),
  locale: z.enum(["en", "ar"]),
  format: z.enum(EXPORT_FORMATS).default("csv"),
});
export function parseVisibleRecordExport(table: string, input: unknown) {
  const allowed = exportableColumnKeys(table);
  const parsed = payload.safeParse(input);
  if (!allowed || !parsed.success) return null;
  const { visibleColumns } = parsed.data;
  if (new Set(visibleColumns).size !== visibleColumns.length || !visibleColumns.every((key) => allowed.has(key)))
    return null;
  return { ...parsed.data, filters: new URLSearchParams(parsed.data.filters) };
}

export function visibleRecordExportPlan(
  table: VisibleTable,
  columns: readonly string[],
  hidden: ReadonlySet<string>,
  locale: "en" | "ar",
) {
  const specs = columns.map((key) => VISIBLE_EXPORT_COLUMNS[table][key]!);
  if (columns.some((key, index) => [key, ...specs[index]!.needs].some((field) => hidden.has(field)))) return null;
  return {
    projection: [...new Set(specs.flatMap((column) => column.select))],
    header: columns.map((key, index) => ({ key, label: specs[index]!.label[locale === "ar" ? 1 : 0] })),
  };
}

export function visibleRecordExportRow(
  table: VisibleTable,
  row: Row,
  columns: readonly string[],
  locale: "en" | "ar",
  labels: VisibleLabels,
) {
  return Object.fromEntries(
    columns.map((key) => {
      const column = VISIBLE_EXPORT_COLUMNS[table][key]!;
      const value = column.value ? column.value(row, locale, labels) : row[key];
      return [key, typeof value === "string" || typeof value === "number" ? value : ""];
    }),
  );
}
