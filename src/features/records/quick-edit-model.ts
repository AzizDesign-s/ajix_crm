import { LEAD_PRIORITIES } from "@/config/site";

export const quickEditTables = ["leads", "contacts", "companies", "deals", "products"] as const;
export type QuickEditTable = (typeof quickEditTables)[number];
export type QuickField = {
  type: "text" | "email" | "tel" | "url" | "number" | "date" | "select";
  required?: boolean;
  options?: readonly string[];
};

/** The few fields people change most. Everything else stays on the full edit page. */
export const QUICK_FIELDS: Record<QuickEditTable, Record<string, QuickField>> = {
  leads: {
    job_title: { type: "text" },
    email: { type: "email" },
    phone: { type: "tel" },
    priority: { type: "select", required: true, options: LEAD_PRIORITIES },
    score: { type: "number" },
    estimated_value: { type: "number" },
  },
  contacts: {
    job_title: { type: "text" },
    department: { type: "text" },
    email: { type: "email" },
    phone: { type: "tel" },
  },
  companies: {
    industry: { type: "text" },
    segment: { type: "text" },
    size_range: { type: "select", options: ["1-10", "11-50", "51-200", "201-500", "501-1000", "1000+"] },
    website: { type: "url" },
    phone: { type: "tel" },
  },
  deals: {
    value: { type: "number" },
    probability: { type: "number" },
    expected_close_date: { type: "date" },
  },
  products: {
    unit_price: { type: "number", required: true },
    unit: { type: "text", required: true },
    status: { type: "select", required: true, options: ["active", "inactive"] },
  },
};

/** Only fields that really changed are sent, so a quick edit never rewrites the rest of the record. */
export function changedQuickValues(before: Record<string, string>, after: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => Object.hasOwn(before, key) && before[key] !== value.trim()),
  );
}
