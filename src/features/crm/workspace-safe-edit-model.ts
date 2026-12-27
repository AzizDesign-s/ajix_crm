import { z } from "zod";
import { canWrite, fieldAccess, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import type { DirectoryEntity } from "./workspace-safe-directory-model";

export const safeEditEntities = {
  leads: "lead",
  contacts: "contact",
  companies: "company",
  deals: "deal",
  products: "product",
} as const;
const allowed = {
  leads: ["first_name", "last_name", "email", "phone", "description"],
  contacts: ["first_name", "last_name", "email", "phone"],
  companies: ["name", "legal_name", "email", "phone", "description"],
  deals: ["name", "description"],
  products: ["name", "description"],
} as const;
export type SafeEditField = (typeof allowed)[DirectoryEntity][number];
const required = new Set<SafeEditField>(["name", "first_name"]);
const bounds = {
  name: 200,
  first_name: 100,
  last_name: 100,
  legal_name: 200,
  email: 254,
  phone: 64,
  description: 1200,
} as const;
const email = z.email();

export function editableProjectedFields(ctx: WorkspaceContext, entity: DirectoryEntity, row: Record<string, unknown>) {
  const permission = entity + ".update";
  if (!canWrite(ctx, permission)) return [];
  if (scopeOf(ctx, permission) === "own" && Object.hasOwn(row, "owner_id") && row.owner_id !== ctx.userId) return [];
  return allowed[entity].flatMap((key) => {
    const value = row[key];
    return Object.hasOwn(row, key) &&
      (typeof value === "string" || value === null) &&
      fieldAccess(ctx, safeEditEntities[entity], key) === "edit"
      ? [{ key, value: value ?? "", maxLength: bounds[key], required: required.has(key) }]
      : [];
  });
}
export function projectedEditPatch(
  fields: ReturnType<typeof editableProjectedFields>,
  values: Record<string, unknown>,
) {
  const available = new Map(fields.map((field) => [field.key, field]));
  const patch: Partial<Record<SafeEditField, string | null>> = {};
  for (const key of Object.keys(values)) {
    const field = available.get(key as SafeEditField);
    const raw = values[key];
    if (!field || typeof raw !== "string") return null;
    const value = raw.trim();
    if (
      (field.required && !value) ||
      value.length > field.maxLength ||
      (field.key === "email" && value && !email.safeParse(value).success)
    )
      return null;
    if (value !== field.value) patch[field.key] = value || null;
  }
  return patch;
}
