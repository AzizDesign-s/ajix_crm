import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { IMPORT_FIELDS, mapAndValidateRow, type ImportEntity } from "@/lib/import";

const modules: Record<ImportEntity, string> = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  product: "products",
  deal: "deals",
};

export function canUseImport(ctx: WorkspaceContext, entity: ImportEntity, write: boolean) {
  return (
    (write ? canWrite(ctx, modules[entity] + ".import") : can(ctx, modules[entity] + ".import")) &&
    (ctx.role.is_superuser || !ctx.fieldPermissions.some((field) => field.entity === entity && field.access !== "edit"))
  );
}

/** Never spread arbitrary JSON from the staging table into a CRM write. */
export function recheckStagedImport(entity: ImportEntity, staged: unknown) {
  if (!staged || typeof staged !== "object" || Array.isArray(staged)) return null;
  const allowed = new Set(IMPORT_FIELDS[entity].map((field) => field.key));
  const items = Object.entries(staged).filter(
    ([key, value]) => allowed.has(key) && (typeof value === "string" || typeof value === "number" || value === null),
  );
  const result = mapAndValidateRow(
    entity,
    Object.fromEntries(items),
    Object.fromEntries(items.map(([key]) => [key, key])),
  );
  return result.errors.length ? null : result.data;
}
