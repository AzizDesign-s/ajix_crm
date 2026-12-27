import { z } from "zod";
import { EXPORT_FORMATS } from "./export-format";
import { formatCurrency } from "./utils";
import { MAX_WORKSPACE_EXPORT_ROWS } from "./workspace-export";

const visibleColumns = [
  "full_name",
  "contact",
  "status_name",
  "source_name",
  "priority",
  "score",
  "estimated_value",
  "owner_name",
  "next_follow_up_at",
  "created_at",
] as const;
export type VisibleLeadColumn = (typeof visibleColumns)[number];
const projection: Record<VisibleLeadColumn, readonly string[]> = {
  full_name: ["full_name"],
  contact: ["email", "phone"],
  status_name: ["status_id"],
  source_name: ["source_id"],
  priority: ["priority"],
  score: ["score"],
  estimated_value: ["estimated_value", "currency"],
  owner_name: ["owner_id"],
  next_follow_up_at: ["next_follow_up_at"],
  created_at: ["created_at"],
};
const aliases: Partial<Record<VisibleLeadColumn, readonly string[]>> = {
  full_name: ["first_name", "last_name"],
  contact: ["email_normalized", "phone_normalized"],
  status_name: ["status"],
  source_name: ["source"],
};
const titles: Record<VisibleLeadColumn, [string, string]> = {
  full_name: ["Name", "الاسم"],
  contact: ["Contact", "بيانات الاتصال"],
  status_name: ["Status", "الحالة"],
  source_name: ["Source", "المصدر"],
  priority: ["Priority", "الأولوية"],
  score: ["Score", "الدرجة"],
  estimated_value: ["Estimated value", "القيمة المقدرة"],
  owner_name: ["Owner", "المسؤول"],
  next_follow_up_at: ["Next follow-up", "المتابعة القادمة"],
  created_at: ["Created at", "تاريخ الإنشاء"],
};
const payload = z.strictObject({
  expectedCount: z.number().int().min(1).max(MAX_WORKSPACE_EXPORT_ROWS),
  filters: z.string().max(8192),
  visibleColumns: z.array(z.enum(visibleColumns)).min(1).max(visibleColumns.length),
  locale: z.enum(["en", "ar"]),
  format: z.enum(EXPORT_FORMATS).optional(),
});

export function parseVisibleLeadExport(input: unknown) {
  const parsed = payload.safeParse(input);
  if (!parsed.success || new Set(parsed.data.visibleColumns).size !== parsed.data.visibleColumns.length) return null;
  return { ...parsed.data, filters: new URLSearchParams(parsed.data.filters) };
}

export function visibleLeadExportPlan(
  columns: readonly VisibleLeadColumn[],
  hidden: ReadonlySet<string>,
  locale: "en" | "ar",
) {
  const authorized = columns.every(
    (column) => ![column, ...projection[column], ...(aliases[column] ?? [])].some((field) => hidden.has(field)),
  );
  if (!authorized) return null;
  return {
    projection: [...new Set(columns.flatMap((column) => projection[column]))],
    header: columns.map((key) => ({ key, label: titles[key][locale === "ar" ? 1 : 0] })),
  };
}
type Labels = {
  statuses: ReadonlyMap<string, string>;
  sources: ReadonlyMap<string, string>;
  owners: ReadonlyMap<string, string>;
};
export function visibleLeadExportRow(
  row: Record<string, unknown>,
  columns: readonly VisibleLeadColumn[],
  locale: "en" | "ar",
  labels: Labels,
) {
  return Object.fromEntries(
    columns.map((column) => {
      let value: unknown;
      switch (column) {
        case "contact":
          value = [row.email, row.phone].filter((v) => typeof v === "string" && v).join(" · ");
          break;
        case "status_name":
          value = labels.statuses.get(String(row.status_id)) ?? "";
          break;
        case "source_name":
          value = labels.sources.get(String(row.source_id)) ?? "";
          break;
        case "owner_name":
          value = labels.owners.get(String(row.owner_id)) ?? "";
          break;
        case "estimated_value": {
          const amount =
            row.estimated_value === null || row.estimated_value === undefined ? NaN : Number(row.estimated_value);
          value =
            Number.isFinite(amount) && typeof row.currency === "string" && /^[A-Z]{3}$/.test(row.currency)
              ? formatCurrency(amount, row.currency, locale)
              : "";
          break;
        }
        default:
          value = row[column];
      }
      return [column, typeof value === "string" || typeof value === "number" ? value : ""];
    }),
  );
}
