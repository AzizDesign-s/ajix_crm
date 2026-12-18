import "server-only";
import type { ZodType } from "zod";
import { z } from "zod";
import { getCustomFields } from "@/features/crm/lookups";
import { ActionError, parseInput, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite, stripReadOnlyFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { validateCustomFields } from "@/lib/validation/custom-fields";

type Table = "contacts" | "companies" | "deals" | "products";

/**
 * Shared create/update for owner-scoped CRM records: validates input and
 * custom fields, enforces field-level and assignment permissions, then writes
 * through the RLS-bound client.
 */
export async function saveOwnedRecord<T extends Record<string, unknown>>(opts: {
  table: Table;
  entity: "contact" | "company" | "deal" | "product";
  prefix: string;
  schema: ZodType<T>;
  input: unknown;
  id?: string;
  transform?: (data: T) => Record<string, unknown>;
  hasOwner?: boolean;
}) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, `${opts.prefix}.${opts.id ? "update" : "create"}`))
    throw new ActionError("You do not have permission to perform this action.", "forbidden");
  const data = parseInput(opts.schema, opts.input);
  const supabase = await createClient();
  const defs = await getCustomFields(ctx.organization.id, opts.entity);
  let existing: Record<string, unknown> = {};
  if (opts.id) {
    const { data: current } = await supabase
      .from(opts.table)
      .select("custom_fields")
      .eq("id", z.string().uuid().parse(opts.id))
      .maybeSingle();
    if (!current) throw new ActionError("Record not found.", "not_found");
    existing = (current.custom_fields as Record<string, unknown>) ?? {};
  }
  const custom = validateCustomFields(
    defs,
    (data as Record<string, unknown>).custom_fields as Record<string, unknown> | undefined,
    existing,
  );
  if (Object.keys(custom.errors).length)
    throw new ActionError("Please correct the highlighted fields.", "validation", custom.errors);

  const ownerId = (data as Record<string, unknown>).owner_id as string | null | undefined;
  if (
    opts.hasOwner !== false &&
    ownerId &&
    ownerId !== ctx.userId &&
    ctx.permissions[`${opts.prefix}.update`] === "own" &&
    !ctx.role.is_superuser
  ) {
    throw new ActionError("You can only assign records to yourself.", "forbidden");
  }
  const base = opts.transform ? opts.transform(data) : (data as Record<string, unknown>);
  const payload = stripReadOnlyFields(ctx, opts.entity, { ...base, custom_fields: custom.values });

  if (opts.id) {
    unwrap(
      await supabase.from(opts.table).update(payload).eq("id", opts.id).select("id").single(),
      `update:${opts.table}`,
    );
    return { id: opts.id };
  }
  const row = {
    ...payload,
    organization_id: ctx.organization.id,
    ...(opts.hasOwner === false ? {} : { owner_id: ownerId ?? ctx.userId }),
  };
  const created = unwrap(await supabase.from(opts.table).insert(row).select("id").single(), `insert:${opts.table}`);
  return { id: created.id as string };
}

const bulkSchema = z.object({
  action: z.enum(["assign", "delete"]),
  ids: z.array(z.string().uuid()).min(1).max(500),
  value: z.string().max(64).optional(),
});

export async function bulkOwnedAction(table: Table, prefix: string, action: string, ids: string[], value?: string) {
  const ctx = await getWorkspace();
  const input = parseInput(bulkSchema, { action, ids, value });
  if (!canWrite(ctx, `${prefix}.${input.action === "delete" ? "delete" : "update"}`))
    throw new ActionError("You do not have permission to perform this action.", "forbidden");
  const supabase = await createClient();
  const patch =
    input.action === "assign"
      ? { owner_id: z.string().uuid().parse(input.value) }
      : { deleted_at: new Date().toISOString() };
  const updated = unwrap(
    await supabase.from(table).update(patch).in("id", input.ids).select("id"),
    `bulk:${table}`,
  ) as { id: string }[];
  if (updated.length === 0)
    throw new ActionError("None of the selected records could be updated with your permissions.", "forbidden");
  return { updated: updated.length };
}

export async function softDelete(table: Table, prefix: string, id: string) {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, `${prefix}.delete`))
    throw new ActionError("You do not have permission to delete this record.", "forbidden");
  const supabase = await createClient();
  const { data } = await supabase
    .from(table)
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", z.string().uuid().parse(id))
    .select("id");
  if (!data?.length) throw new ActionError("You cannot delete this record.", "forbidden");
}
