/**
 * Pure helpers for spreadsheet imports: column mapping suggestions and row
 * normalisation/validation. Parsing of file bytes lives in features/imports.
 */

export type ImportEntity = "lead" | "contact" | "company" | "product" | "deal";

export type ImportField = {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
  kind?: "email" | "phone" | "number" | "url" | "priority" | "percent" | "date" | "text";
};

export const IMPORT_FIELDS: Record<ImportEntity, ImportField[]> = {
  lead: [
    {
      key: "first_name",
      label: "First name",
      required: true,
      aliases: ["first name", "firstname", "given name", "name", "full name", "الاسم", "الاسم الأول"],
    },
    {
      key: "last_name",
      label: "Last name",
      aliases: ["last name", "lastname", "surname", "family name", "اسم العائلة"],
    },
    {
      key: "email",
      label: "Email",
      kind: "email",
      aliases: ["email", "e-mail", "email address", "mail", "البريد الإلكتروني"],
    },
    {
      key: "phone",
      label: "Phone",
      kind: "phone",
      aliases: ["phone", "mobile", "phone number", "tel", "telephone", "contact number", "الهاتف", "الجوال"],
    },
    { key: "whatsapp", label: "WhatsApp", kind: "phone", aliases: ["whatsapp", "wa"] },
    {
      key: "company_name",
      label: "Company",
      aliases: ["company", "company name", "organization", "organisation", "business", "الشركة"],
    },
    { key: "job_title", label: "Job title", aliases: ["job title", "title", "position", "role", "designation"] },
    { key: "website", label: "Website", kind: "url", aliases: ["website", "url", "web", "site"] },
    { key: "city", label: "City", aliases: ["city", "emirate", "المدينة"] },
    { key: "country", label: "Country", aliases: ["country", "الدولة"] },
    {
      key: "estimated_value",
      label: "Estimated value",
      kind: "number",
      aliases: ["value", "budget", "estimated value", "amount", "deal value"],
    },
    { key: "priority", label: "Priority", kind: "priority", aliases: ["priority"] },
    { key: "source", label: "Source", aliases: ["source", "lead source", "channel"] },
    { key: "status", label: "Status", aliases: ["status", "lead status", "stage"] },
    { key: "description", label: "Notes", aliases: ["notes", "description", "comments", "remarks"] },
  ],
  contact: [
    {
      key: "first_name",
      label: "First name",
      required: true,
      aliases: ["first name", "firstname", "name", "full name"],
    },
    { key: "last_name", label: "Last name", aliases: ["last name", "lastname", "surname"] },
    { key: "email", label: "Email", kind: "email", aliases: ["email", "e-mail", "email address"] },
    { key: "phone", label: "Phone", kind: "phone", aliases: ["phone", "mobile", "phone number", "tel"] },
    { key: "job_title", label: "Job title", aliases: ["job title", "title", "position"] },
    { key: "department", label: "Department", aliases: ["department", "dept"] },
    { key: "company", label: "Company", aliases: ["company", "company name", "organization", "account"] },
  ],
  company: [
    {
      key: "name",
      label: "Company name",
      required: true,
      aliases: ["name", "company", "company name", "account", "organization"],
    },
    { key: "industry", label: "Industry", aliases: ["industry", "sector"] },
    { key: "website", label: "Website", kind: "url", aliases: ["website", "url", "domain"] },
    { key: "email", label: "Email", kind: "email", aliases: ["email"] },
    { key: "phone", label: "Phone", kind: "phone", aliases: ["phone", "telephone"] },
    {
      key: "tax_registration_number",
      label: "TRN",
      aliases: ["trn", "tax number", "vat number", "tax registration number"],
    },
    { key: "segment", label: "Segment", aliases: ["segment", "tier"] },
  ],
  product: [
    { key: "name", label: "Name", required: true, aliases: ["name", "product", "item", "service"] },
    { key: "sku", label: "SKU", aliases: ["sku", "code", "item code"] },
    {
      key: "unit_price",
      label: "Unit price",
      kind: "number",
      required: true,
      aliases: ["price", "unit price", "rate", "amount"],
    },
    { key: "item_type", label: "Type", aliases: ["type", "item type"] },
    { key: "unit", label: "Unit", aliases: ["unit", "uom"] },
    { key: "tax_rate", label: "Tax rate", kind: "number", aliases: ["tax", "vat", "tax rate", "vat %"] },
    { key: "description", label: "Description", aliases: ["description", "details"] },
  ],
  deal: [
    {
      key: "name",
      label: "Deal name",
      required: true,
      aliases: ["name", "deal", "deal name", "title", "opportunity", "اسم الصفقة"],
    },
    { key: "value", label: "Value", kind: "number", aliases: ["value", "amount", "deal value", "القيمة"] },
    { key: "pipeline", label: "Pipeline", aliases: ["pipeline", "مسار المبيعات"] },
    { key: "stage", label: "Stage", aliases: ["stage", "deal stage", "المرحلة"] },
    { key: "probability", label: "Probability", kind: "percent", aliases: ["probability", "probability %"] },
    {
      key: "expected_close_date",
      label: "Expected close date",
      kind: "date",
      aliases: ["expected close date", "close date", "expected close"],
    },
    {
      key: "contact_email",
      label: "Contact email",
      kind: "email",
      aliases: ["contact email", "email", "contact", "البريد الإلكتروني"],
    },
    { key: "company", label: "Company", aliases: ["company", "company name", "account", "الشركة"] },
    { key: "description", label: "Description", aliases: ["description", "notes", "details"] },
  ],
};

export const importEntities = ["lead", "contact", "company", "product", "deal"] as const;
export const MAX_IMPORT_ROWS = 5000;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Suggests a field for each column header using exact and alias matching. */
export function suggestMapping(entity: ImportEntity, headers: string[]): Record<string, string> {
  const fields = IMPORT_FIELDS[entity];
  const used = new Set<string>();
  const mapping: Record<string, string> = {};
  for (const header of headers) {
    const h = norm(header);
    const field = fields.find((f) => !used.has(f.key) && (norm(f.key) === h || f.aliases.some((a) => norm(a) === h)));
    if (field) {
      mapping[header] = field.key;
      used.add(field.key);
    }
  }
  return mapping;
}

/** Columns of the file that no field was chosen for, so nothing in them is imported. */
export function skippedColumns(headers: readonly string[], mapping: Record<string, string>) {
  return headers.filter((header) => header.trim() && !mapping[header]);
}

/** Numbers as people write them in the UAE, stored the way the rest of the CRM stores them: +971501234567. */
export function normalizePhone(value: string) {
  const digits = value.replace(/[\s()\-]/g, "");
  if (/^05\d{8}$/.test(digits)) return "+971" + digits.slice(1);
  if (/^00971\d{8,9}$/.test(digits)) return "+" + digits.slice(2);
  if (/^9715\d{8}$/.test(digits)) return "+" + digits;
  // Excel drops the leading zero of a mobile number.
  if (/^5\d{8}$/.test(digits)) return "+971" + digits;
  if (/^\+971\d{8,9}$/.test(digits)) return digits;
  return value;
}

export type ImportProblem = "required" | "email" | "phone" | "number" | "percent" | "date" | "priority";
/** The wording of one row problem. The default is English; screens pass the reader's language. */
export type ImportWording = {
  label: (field: ImportField) => string;
  problem: (kind: ImportProblem, label: string) => string;
};
const ENGLISH: Record<ImportProblem, string> = {
  required: "is required",
  email: "is not a valid email",
  phone: "is not a valid phone number",
  number: "must be a positive number",
  percent: "must be a whole number from 0 to 100",
  date: "must be a date like 2026-03-31",
  priority: "must be low, medium, high or urgent",
};
export const englishImportWording: ImportWording = {
  label: (field) => field.label,
  problem: (kind, label) => `${label} ${ENGLISH[kind]}`,
};

export type RowResult = { data: Record<string, string | number | null>; errors: string[] };

/** Applies the mapping to one raw row and validates the result. */
export function mapAndValidateRow(
  entity: ImportEntity,
  raw: Record<string, unknown>,
  mapping: Record<string, string>,
  wording: ImportWording = englishImportWording,
): RowResult {
  const fields = IMPORT_FIELDS[entity];
  const data: Record<string, string | number | null> = {};
  const errors: string[] = [];
  for (const [column, key] of Object.entries(mapping)) {
    if (!key) continue;
    const value = raw[column];
    const text = value === null || value === undefined ? "" : String(value).trim();
    if (text) data[key] = text.slice(0, 2000);
  }
  // A single "full name" column mapped to first_name is split into first/last.
  if (entity === "lead" || entity === "contact") {
    const first = data.first_name;
    if (typeof first === "string" && !data.last_name && first.includes(" ")) {
      const [f, ...rest] = first.split(/\s+/);
      data.first_name = f ?? first;
      data.last_name = rest.join(" ");
    }
  }
  for (const f of fields) {
    const refuse = (kind: ImportProblem) => errors.push(wording.problem(kind, wording.label(f)));
    const v = data[f.key];
    if (f.required && (v === undefined || v === "")) {
      refuse("required");
      continue;
    }
    if (v === undefined || v === null) continue;
    const s = String(v);
    switch (f.kind) {
      case "email":
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) refuse("email");
        else data[f.key] = s.toLowerCase();
        break;
      case "phone":
        if (!/^\+?[0-9 ()\-]{7,20}$/.test(s)) refuse("phone");
        else data[f.key] = normalizePhone(s);
        break;
      case "number": {
        const n = Number(s.replace(/[,\s]|AED|USD|SAR/gi, ""));
        if (!Number.isFinite(n) || n < 0) refuse("number");
        else data[f.key] = Math.round(n * 100) / 100;
        break;
      }
      case "percent": {
        const n = Number(s.replace(/%$/, ""));
        if (!Number.isInteger(n) || n < 0 || n > 100) refuse("percent");
        else data[f.key] = n;
        break;
      }
      case "date": {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T00:00:00Z") : null;
        if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== s) refuse("date");
        break;
      }
      case "url":
        data[f.key] = /^https?:\/\//i.test(s) ? s : `https://${s}`;
        break;
      case "priority": {
        const p = s.toLowerCase();
        if (!["low", "medium", "high", "urgent"].includes(p)) refuse("priority");
        else data[f.key] = p;
        break;
      }
    }
  }
  return { data, errors };
}

export function phoneTail(phone: unknown) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-9) : null;
}
