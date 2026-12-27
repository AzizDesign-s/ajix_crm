"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { quickEditNeedsForm } from "@/features/customization/record-layout-model";
import { checkRecordLayout, loadRecordLayout } from "@/features/customization/record-layout-read";
import { getWorkspace } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { companySchema, contactSchema, dealSchema, leadSchema, productSchema } from "@/lib/validation/schemas";
import { QUICK_FIELDS, quickEditTables, type QuickEditTable } from "./quick-edit-model";
import { updateWorkspaceRecordVersion, workspaceEditRevision } from "./workspace-record-revision";

const target = z.strictObject({ table: z.enum(quickEditTables), id: z.uuid() });
const change = target.extend({
  expectedUpdatedAt: workspaceEditRevision,
  values: z.record(z.string().max(40), z.string().max(300)),
});
const entities = {
  leads: { entity: "lead", shape: leadSchema.shape },
  contacts: { entity: "contact", shape: contactSchema.shape },
  companies: { entity: "company", shape: companySchema.shape },
  deals: { entity: "deal", shape: dealSchema.shape },
  products: { entity: "product", shape: productSchema.shape },
} as const;

async function editable(table: QuickEditTable, id: string) {
  const [ctx, t] = await Promise.all([getWorkspace(), getTranslations("quickEdit")]);
  const refused = () => new ActionError(t("refused"), "forbidden");
  if (!canWrite(ctx, `${table}.update`)) throw refused();
  const fields = Object.keys(QUICK_FIELDS[table]).filter(
    (field) => fieldAccess(ctx, entities[table].entity, field) === "edit",
  );
  if (!fields.length) throw refused();
  const client = await createClient();
  const extra = table === "products" ? [] : ["owner_id", ...(table === "deals" ? [] : ["archived_at"])];
  const { data, error } = await client
    .from(table)
    .select(["id", "updated_at", ...extra, ...fields].join(","))
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  const row = data as unknown as Record<string, unknown> | null;
  if (error || !row || row.archived_at) throw refused();
  if (table !== "products" && !canActOnRecord(ctx, `${table}.update`, (row.owner_id as string | null) ?? null, true))
    throw refused();
  return { ctx, t, client, fields, row };
}

export async function loadQuickEdit(input: unknown) {
  return runAction(async () => {
    const { table, id } = parseInput(target, input);
    const { fields, row } = await editable(table, id);
    return {
      updatedAt: String(row.updated_at),
      values: Object.fromEntries(
        fields.map((field) => [field, row[field] === null || row[field] === undefined ? "" : String(row[field])]),
      ),
    };
  });
}

export async function saveQuickEdit(input: unknown) {
  return runAction(async () => {
    const { table, id, expectedUpdatedAt, values } = parseInput(change, input);
    const { ctx, t, client, fields } = await editable(table, id);
    const names = Object.keys(values);
    if (!names.length || names.some((name) => !fields.includes(name))) throw new ActionError(t("refused"), "forbidden");
    const shape = entities[table].shape as Record<string, z.ZodType>;
    const payload: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    for (const name of names) {
      const raw = values[name]!.trim();
      if (!raw) {
        if (QUICK_FIELDS[table][name]!.required) errors[name] = t("required");
        else payload[name] = null;
        continue;
      }
      const parsed = shape[name]!.safeParse(raw);
      if (parsed.success) payload[name] = parsed.data;
      else errors[name] = t("invalid");
    }
    const { entity } = entities[table];
    if (quickEditNeedsForm(await loadRecordLayout(ctx.organization.id, entity), payload))
      throw new ActionError(t("needsForm"), "validation");
    Object.assign(
      errors,
      await checkRecordLayout(ctx, entity, { values: payload, custom: {}, customKeys: [], update: true }),
    );
    if (Object.keys(errors).length) throw new ActionError(t("check"), "validation", errors);
    await updateWorkspaceRecordVersion(client, table, ctx.organization.id, id, payload, expectedUpdatedAt);
    revalidatePath(`/[locale]/app/${table}/${id}`, "page");
  });
}
