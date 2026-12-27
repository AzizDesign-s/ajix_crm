import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { FormSection } from "@/components/forms/record-form";
import { can, redactFields, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { copyableValues, RECORD_COPY_FIELDS, type CopyTable } from "./record-copy-model";

/** Loads the shared details of an existing record for a new one. Nothing is saved until the person submits the form. */
export async function loadRecordCopy(ctx: WorkspaceContext, table: CopyTable, id: string | undefined) {
  if (!id) return { state: "none", values: {} as Record<string, unknown> } as const;
  const missing = { state: "missing", values: {} as Record<string, unknown> } as const;
  if (!z.uuid().safeParse(id).success || !can(ctx, `${table}.read`)) return missing;
  const { entity, fields, named } = RECORD_COPY_FIELDS[table];
  const supabase = await createClient();
  let query = supabase
    .from(table)
    .select([...fields, ...(named ? ["name"] : [])].join(","))
    .eq("organization_id", ctx.organization.id)
    .eq("id", id)
    .is("deleted_at", null);
  if (table !== "deals" && table !== "products") query = query.is("archived_at", null);
  const { data } = await query.maybeSingle();
  if (!data) return missing;
  const values = redactFields(ctx, entity, data as unknown as Record<string, unknown>) as Record<string, unknown>;
  if (named && typeof values.name === "string") {
    const t = await getTranslations("recordPager");
    values.name = t("copyName", { name: values.name.slice(0, 180) });
  }
  return { state: "ready", values } as const;
}

export function recordCopyDefaults(sections: FormSection[], values: Record<string, unknown>) {
  return copyableValues(
    sections.flatMap((section) => section.fields),
    values,
  );
}
