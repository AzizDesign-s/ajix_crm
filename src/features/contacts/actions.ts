"use server";

import { bulkOwnedAction, saveOwnedRecord, softDelete } from "@/features/records/crud";
import { ActionError, runAction } from "@/lib/actions";
import { getTranslations } from "next-intl/server";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { unavailableWorkspaceEdit, workspaceEditRevision } from "@/features/records/workspace-record-revision";
import { companyAddressAccess, companyAddressSubmitted, mergeCompanyAddresses } from "./company-addresses-model";
import { parseSecondaryMethods, secondaryMethodAccess } from "./secondary-methods";
import { contactSchema, companySchema } from "@/lib/validation/schemas";

export async function saveContact(input: Record<string, unknown>, id?: string, expectedUpdatedAt?: string) {
  return runAction(async () => {
    const [t, ctx] = await Promise.all([getTranslations("contacts"), getWorkspace()]);
    return saveOwnedRecord({
      table: "contacts",
      entity: "contact",
      prefix: "contacts",
      schema: contactSchema,
      input,
      id,
      expectedUpdatedAt,
      transform: ({ extra_emails, extra_phones, ...rest }) => {
        const payload: Record<string, unknown> = { ...rest };
        const errors: Record<string, string> = {};
        for (const spec of [
          {
            key: "extra_emails",
            target: "emails",
            value: extra_emails,
            kind: "email",
            invalid: "invalidSecondaryEmail",
          },
          {
            key: "extra_phones",
            target: "phones",
            value: extra_phones,
            kind: "phone",
            invalid: "invalidSecondaryPhone",
          },
        ] as const) {
          if (spec.value == null || secondaryMethodAccess(ctx, spec.kind) !== "edit") continue;
          const result = parseSecondaryMethods(spec.value, spec.kind);
          if ("error" in result) errors[spec.key] = t(result.error === "maximum" ? "maximumSecondary" : spec.invalid);
          else payload[spec.target] = result.values;
        }
        if (Object.keys(errors).length) throw new ActionError(t("secondaryMethods"), "validation", errors);
        return payload;
      },
    });
  }, "Contact saved");
}

export async function bulkContactAction(action: string, ids: string[], value?: string) {
  return runAction(() => bulkOwnedAction("contacts", "contacts", action, ids, value), "Contacts updated");
}

export async function deleteContact(id: string) {
  return runAction(() => softDelete("contacts", "contacts", id), "Contact deleted");
}

export async function saveCompany(input: Record<string, unknown>, id?: string, expectedUpdatedAt?: string) {
  return runAction(async () => {
    const [ctx, t] = await Promise.all([getWorkspace(), getTranslations("workspaceCompanyAddresses")]);
    const editable = companyAddressAccess(ctx) === "edit" && companyAddressSubmitted(input);
    let existing: unknown = [];
    if (editable && id) {
      if (!canWrite(ctx, "companies.update")) throw new ActionError(t("unavailable"), "forbidden");
      const revision = workspaceEditRevision.safeParse(expectedUpdatedAt);
      if (!revision.success) return unavailableWorkspaceEdit(expectedUpdatedAt);
      const db = await createClient();
      const { data, error } = await db
        .from("companies")
        .select("addresses")
        .eq("id", id)
        .eq("organization_id", ctx.organization.id)
        .is("deleted_at", null)
        .is("archived_at", null)
        .eq("updated_at", revision.data)
        .maybeSingle();
      if (error || !data) return unavailableWorkspaceEdit(expectedUpdatedAt);
      existing = data.addresses;
    }
    return saveOwnedRecord({
      table: "companies",
      entity: "company",
      prefix: "companies",
      schema: companySchema,
      input,
      id,
      expectedUpdatedAt,
      transform: (data) => {
        const {
          address,
          city,
          country,
          billing_address,
          billing_city,
          billing_country,
          shipping_address,
          shipping_city,
          shipping_country,
          ...rest
        } = data;
        if (!editable) return rest;
        const addresses = mergeCompanyAddresses(
          existing,
          {
            address,
            city,
            country,
            billing_address,
            billing_city,
            billing_country,
            shipping_address,
            shipping_city,
            shipping_country,
          },
          input,
        );
        if (!addresses) throw new ActionError(t("unavailable"), "validation");
        return { ...rest, addresses };
      },
    });
  }, "Company saved");
}

export async function bulkCompanyAction(action: string, ids: string[], value?: string) {
  return runAction(() => bulkOwnedAction("companies", "companies", action, ids, value), "Companies updated");
}

export async function deleteCompany(id: string) {
  return runAction(() => softDelete("companies", "companies", id), "Company deleted");
}
