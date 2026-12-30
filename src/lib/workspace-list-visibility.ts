import { escapeSearch } from "@/lib/list-params";
import { phoneSearchDigits } from "@/lib/phone";
import { redactFields, type WorkspaceContext } from "@/lib/permissions";

type FieldContext = Pick<WorkspaceContext, "fieldPermissions" | "role">;

/** Keep search/sort/filter inputs aligned with the fields the UI may disclose. */
export function visibleWorkspaceFields<T extends string>(ctx: FieldContext, entity: string, fields: readonly T[]): T[] {
  const projected = redactFields(ctx, entity, Object.fromEntries(fields.map((field) => [field, true])));
  return fields.filter((field) => Object.hasOwn(projected, field));
}

export function workspaceListSearch(ctx: FieldContext, entity: string, fields: readonly string[], term: string) {
  const q = escapeSearch(term);
  const visible = visibleWorkspaceFields(ctx, entity, fields);
  if (!visible.length || !q.trim()) return null;
  const parts = visible.map((field) => `${field}.ilike.%${q}%`);
  const digits = visible.includes("phone") ? phoneSearchDigits(term) : null;
  if (digits) parts.push(`phone_normalized.like.%${digits}%`);
  return parts.join(",");
}

export function visibleWorkspaceFilters<T extends { key: string }>(
  ctx: FieldContext,
  entity: string,
  filters: T[],
): T[] {
  const allowed = visibleWorkspaceFields(ctx, entity, ["owner_id"]).length > 0;
  return allowed ? filters : filters.filter((filter) => filter.key !== "owner");
}
