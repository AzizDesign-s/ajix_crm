import { can, fieldAccess, scopeCovers, type RecordScope, type WorkspaceContext } from "@/lib/permissions";

export const costReadPermission = "products.cost_read";
export const costUpdatePermission = "products.cost_update";
export function isProductCostPermission(key: string) {
  return key === costReadPermission || key === costUpdatePermission;
}
const ordered: readonly RecordScope[] = ["all", "team", "own"];
export function productCostPermissionScope(
  key: string,
  scopes: Readonly<Record<string, RecordScope | "">>,
): RecordScope | null {
  const required =
    key === costReadPermission
      ? ["products.read", costReadPermission]
      : key === costUpdatePermission
        ? ["products.read", "products.update", costReadPermission, costUpdatePermission]
        : [];
  if (!required.length) return null;
  return (
    ordered.find((scope) => required.every((permission) => scopeCovers(scopes[permission] || null, scope))) ?? null
  );
}
export function mayReadProductCost(ctx: WorkspaceContext) {
  return (
    can(ctx, "products.read") &&
    can(ctx, costReadPermission) &&
    ["id", "currency", "unit_cost"].every((field) => fieldAccess(ctx, "product", field) !== "hidden")
  );
}
export function mayUpdateProductCost(ctx: WorkspaceContext) {
  return (
    mayReadProductCost(ctx) &&
    ctx.accessLevel === "write" &&
    can(ctx, "products.update") &&
    can(ctx, costUpdatePermission) &&
    fieldAccess(ctx, "product", "unit_cost") === "edit"
  );
}
