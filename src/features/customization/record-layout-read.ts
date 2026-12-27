import "server-only";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import type { FormSection } from "@/components/forms/record-form";
import { companyAddressAccess } from "@/features/contacts/company-addresses-model";
import { secondaryMethodAccess } from "@/features/contacts/secondary-methods";
import { canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  applyRecordLayout,
  recordLayoutErrors,
  recordLayoutSchema,
  type LayoutEntity,
  type RecordLayout,
} from "./record-layout-model";

/** The layout for this person's role, or the workspace one. Null keeps the standard form. */
export const loadRecordLayout = cache(async (orgId: string, entity: LayoutEntity): Promise<RecordLayout | null> => {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_record_layout", { p_org: orgId, p_entity: entity, p_operation: "read" });
  const parsed = recordLayoutSchema.safeParse(error ? null : data);
  return parsed.success ? parsed.data : null;
});

export async function withRecordLayout(
  ctx: Pick<WorkspaceContext, "organization">,
  entity: LayoutEntity,
  locale: string,
  sections: FormSection[],
) {
  return applyRecordLayout(sections, await loadRecordLayout(ctx.organization.id, entity), locale);
}

const ADDRESS = /^((billing|shipping)_)?(address|city|country)$/;
function mayEdit(ctx: WorkspaceContext, entity: LayoutEntity, field: string) {
  if (field.startsWith("custom_fields.")) {
    const key = field.slice(14);
    return ["custom_fields", key, "custom_field." + key, field].every(
      (name) => fieldAccess(ctx, entity, name) === "edit",
    );
  }
  if (entity === "company" && ADDRESS.test(field)) return companyAddressAccess(ctx) === "edit";
  if (field === "extra_emails" || field === "extra_phones")
    return secondaryMethodAccess(ctx, field === "extra_emails" ? "email" : "phone") === "edit";
  if (entity === "lead" && field === "owner_id" && !canWrite(ctx, "leads.assign")) return false;
  return fieldAccess(ctx, entity, field) === "edit";
}

/** Errors by form field name for a record about to be saved. */
export async function checkRecordLayout(
  ctx: WorkspaceContext,
  entity: LayoutEntity,
  input: {
    values: Record<string, unknown>;
    custom: Record<string, unknown>;
    /** Active custom fields that this save handles. Others are left alone. */
    customKeys: readonly string[];
    /** On an update, a field that was not sent keeps its stored value and is not judged. */
    update: boolean;
  },
) {
  const layout = await loadRecordLayout(ctx.organization.id, entity);
  if (!layout) return {};
  const t = await getTranslations("recordLayouts");
  const flat: Record<string, unknown> = { ...input.values };
  delete flat.custom_fields;
  for (const [key, value] of Object.entries(input.custom)) flat["custom_fields." + key] = value;
  return recordLayoutErrors(
    layout,
    flat,
    (field) =>
      mayEdit(ctx, entity, field) &&
      (field.startsWith("custom_fields.")
        ? input.customKeys.includes(field.slice(14))
        : !input.update || flat[field] !== undefined),
    {
      required: t("error.required"),
      min: (limit) => t("error.min", { limit }),
      max: (limit) => t("error.max", { limit }),
      short: (limit) => t("error.short", { limit }),
      long: (limit) => t("error.long", { limit }),
    },
  );
}
