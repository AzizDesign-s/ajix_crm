import { z } from "zod";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { visibleWorkspaceFields } from "@/lib/workspace-list-visibility";
import type { DirectoryEntity } from "./workspace-safe-directory-model";
import { safeEditEntities } from "./workspace-safe-edit-model";

const names = {
  leads: "first_name",
  contacts: "first_name",
  companies: "name",
  deals: "name",
  products: "name",
} as const;
const options = {
  leads: ["last_name", "email", "phone"],
  contacts: ["last_name", "email", "phone"],
  companies: ["email", "phone"],
  deals: ["value"],
  products: ["unit_price"],
} as const;
export function safeCreateFields(ctx: WorkspaceContext, entity: DirectoryEntity) {
  const singular = safeEditEntities[entity];
  const allowed = visibleWorkspaceFields(ctx, singular, [names[entity], ...options[entity]]);
  return allowed
    .filter((field) => fieldAccess(ctx, singular, field) === "edit")
    .map((key) => ({
      key,
      required: key === names[entity],
      type:
        key === "email"
          ? "email"
          : key === "phone"
            ? "tel"
            : key === "value" || key === "unit_price"
              ? "number"
              : "text",
      maxLength: key === "first_name" || key === "last_name" ? 100 : key === "email" ? 254 : key === "phone" ? 64 : 200,
    }));
}
export function parseSafeCreate(ctx: WorkspaceContext, entity: DirectoryEntity, value: Record<string, unknown>) {
  const fields = safeCreateFields(ctx, entity);
  if (!fields.some((f) => f.required)) return null;
  const extras =
    entity === "leads"
      ? ["status_id"]
      : entity === "deals"
        ? ["stage_choice"]
        : entity === "products"
          ? ["item_type"]
          : [];
  if (Object.keys(value).some((k) => !fields.some((f) => f.key === k) && !extras.includes(k))) return null;
  const patch: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = value[f.key];
    if (raw === undefined && !f.required) continue;
    if (typeof raw !== "string") return null;
    const v = raw.trim();
    if (f.required && !v) return null;
    if (!v) continue;
    if (
      v.length > f.maxLength ||
      (f.type === "email" && !z.email().safeParse(v).success) ||
      (f.type === "number" && !/^\d{1,12}(\.\d{1,2})?$/.test(v))
    )
      return null;
    patch[f.key] = v;
  }
  if (entity === "leads") {
    if (!z.uuid().safeParse(value.status_id).success) return null;
    patch.status_id = value.status_id;
  }
  if (entity === "deals") {
    if (typeof value.stage_choice !== "string") return null;
    const parts = value.stage_choice.split(":");
    if (parts.length !== 2 || !parts.every((s) => z.uuid().safeParse(s).success)) return null;
    [patch.pipeline_id, patch.stage_id] = parts;
  }
  if (entity === "products") {
    if (!["product", "service"].includes(String(value.item_type))) return null;
    patch.item_type = value.item_type;
  }
  return patch;
}
