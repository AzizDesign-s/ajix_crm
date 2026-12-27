import "server-only";
import { getTranslations } from "next-intl/server";
import { getAllPipelines, getLeadSources, getLeadStatuses } from "@/features/crm/lookups";

type Named = { name: string; name_ar?: string | null };
const GAPS = { Unspecified: "unspecified", Unassigned: "unassigned", "No date": "noDate", "Unnamed member": "unnamed" };

/** Report rows carry stored codes and default names. This gives the text a reader should see for each. */
export async function reportValueNames(report: string, org: string, locale: string) {
  const at = locale === "ar" ? ("ar" as const) : ("en" as const);
  const [types, quotation, extras] = await Promise.all([
    getTranslations({ locale: at, namespace: "activities.types" }),
    getTranslations({ locale: at, namespace: "quotations" }),
    getTranslations({ locale: at, namespace: "reportExtras" }),
  ]);
  let named: Named[] = [];
  if (at === "ar") {
    if (report === "leads_by_status") named = await getLeadStatuses(org);
    else if (report === "lead_sources") named = await getLeadSources(org);
    else if (report === "pipeline") named = (await getAllPipelines(org)).flatMap((pipeline) => pipeline.stages);
  }
  const arabic = new Map(named.flatMap((row) => (row.name_ar ? [[row.name, row.name_ar] as const] : [])));
  return (column: string, value: string) => {
    if (column === "outcome" && (value === "won" || value === "lost")) return extras(`column.${value}_count`);
    if (column === "internal_status" || column === "customer_status") {
      const key = `${column === "internal_status" ? "internal" : "customer"}.${value}` as "internal.draft";
      return quotation.has(key) ? quotation(key) : value;
    }
    if (column !== "label") return value;
    if (report === "activities" && types.has(value as "task")) return types(value as "task");
    const gap = GAPS[value as keyof typeof GAPS];
    return gap ? extras(`value.${gap}` as "value.noDate") : (arabic.get(value) ?? value);
  };
}
