/**
 * Pure helpers for spreadsheet imports: column mapping suggestions and row
 * normalisation/validation. Parsing of file bytes lives in features/imports.
 */

export type ImportEntity = "lead" | "contact" | "company" | "product";

export type ImportField = {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
  kind?: "email" | "phone" | "number" | "url" | "priority" | "text";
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
};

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

export type RowResult = { data: Record<string, string | number | null>; errors: string[] };

/** Applies the mapping to one raw row and validates the result. */
export function mapAndValidateRow(
  entity: ImportEntity,
  raw: Record<string, unknown>,
  mapping: Record<string, string>,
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
    const v = data[f.key];
    if (f.required && (v === undefined || v === "")) {
      errors.push(`${f.label} is required`);
      continue;
    }
    if (v === undefined || v === null) continue;
    const s = String(v);
    switch (f.kind) {
      case "email":
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) errors.push(`${f.label} is not a valid email`);
        else data[f.key] = s.toLowerCase();
        break;
      case "phone":
        if (!/^\+?[0-9 ()\-]{7,20}$/.test(s)) errors.push(`${f.label} is not a valid phone number`);
        break;
      case "number": {
        const n = Number(s.replace(/[,\s]|AED|USD|SAR/gi, ""));
        if (!Number.isFinite(n) || n < 0) errors.push(`${f.label} must be a positive number`);
        else data[f.key] = Math.round(n * 100) / 100;
        break;
      }
      case "url":
        data[f.key] = /^https?:\/\//i.test(s) ? s : `https://${s}`;
        break;
      case "priority": {
        const p = s.toLowerCase();
        if (!["low", "medium", "high", "urgent"].includes(p))
          errors.push(`${f.label} must be low, medium, high or urgent`);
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
