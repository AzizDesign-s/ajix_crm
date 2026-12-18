"use server";

import { bulkOwnedAction, saveOwnedRecord, softDelete } from "@/features/records/crud";
import { runAction } from "@/lib/actions";
import { contactSchema, companySchema } from "@/lib/validation/schemas";

const splitList = (value: unknown) =>
  String(value ?? "")
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);

export async function saveContact(input: Record<string, unknown>, id?: string) {
  return runAction(
    () =>
      saveOwnedRecord({
        table: "contacts",
        entity: "contact",
        prefix: "contacts",
        schema: contactSchema,
        input,
        id,
        transform: ({ extra_emails, extra_phones, ...rest }) => ({
          ...rest,
          emails: splitList(extra_emails).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)),
          phones: splitList(extra_phones).filter((p) => /^\+?[0-9 ()\-]{7,20}$/.test(p)),
        }),
      }),
    "Contact saved",
  );
}

export async function bulkContactAction(action: string, ids: string[], value?: string) {
  return runAction(() => bulkOwnedAction("contacts", "contacts", action, ids, value), "Contacts updated");
}

export async function deleteContact(id: string) {
  return runAction(() => softDelete("contacts", "contacts", id), "Contact deleted");
}

export async function saveCompany(input: Record<string, unknown>, id?: string) {
  return runAction(
    () =>
      saveOwnedRecord({
        table: "companies",
        entity: "company",
        prefix: "companies",
        schema: companySchema,
        input,
        id,
        transform: ({ address, city, country, ...rest }) => ({
          ...rest,
          addresses:
            address || city || country
              ? [{ label: "Primary", line1: address ?? null, city: city ?? null, country: country ?? null }]
              : [],
        }),
      }),
    "Company saved",
  );
}

export async function bulkCompanyAction(action: string, ids: string[], value?: string) {
  return runAction(() => bulkOwnedAction("companies", "companies", action, ids, value), "Companies updated");
}

export async function deleteCompany(id: string) {
  return runAction(() => softDelete("companies", "companies", id), "Company deleted");
}
