import { can } from "@/lib/permissions";
import type { WorkspaceContext } from "@/lib/permissions";
import { canUseImport } from "@/features/imports/safety";

const entries = [
  { module: "leads", entity: "lead", importable: true },
  { module: "contacts", entity: "contact", importable: true },
  { module: "companies", entity: "company", importable: true },
  { module: "deals", entity: "deal", importable: true },
  { module: "products", entity: "product", importable: true },
] as const;

export function workspaceDataTools(ctx: WorkspaceContext, license: unknown) {
  if (license !== "full" || !can(ctx, "settings.manage")) return [];
  return entries.flatMap((entry) => {
    const { module, entity } = entry;
    const rawAvailable =
      ctx.role.is_superuser || !ctx.fieldPermissions.some((f) => f.entity === entity && f.access === "hidden");
    const importHref =
      entry.importable && rawAvailable && canUseImport(ctx, entry.entity, true) ? `/app/${module}/import` : null;
    const exportHref =
      rawAvailable && can(ctx, module + ".read") && can(ctx, module + ".export") ? `/api/export/${module}` : null;
    return importHref || exportHref ? [{ module, importHref, exportHref }] : [];
  });
}

export function workspaceTrackedStorage(ctx: WorkspaceContext) {
  if (!can(ctx, "settings.manage")) return null;
  const used = ctx.organization.storage_used_bytes;
  if (!Number.isSafeInteger(used) || used < 0) return null;
  const limit = ctx.subscription?.storage_limit_mb;
  const bytes = typeof limit === "number" && limit > 0 ? limit * 1024 * 1024 : null;
  return { used, limit: bytes !== null && Number.isSafeInteger(bytes) ? bytes : null };
}
