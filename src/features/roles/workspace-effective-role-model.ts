import type { FieldAccess, RecordScope } from "@/lib/permissions";
import {
  costUpdatePermission,
  isProductCostPermission,
  productCostPermissionScope,
} from "@/features/products/workspace-product-cost-permissions";

type Permission = { key: string; module_key: string; action: string; supports_scope: boolean };
type Grant = { permission_key: string; scope: RecordScope };
const writeActions = new Set([
  "manage",
  "create",
  "update",
  "delete",
  "assign",
  "import",
  "convert",
  "approve",
  "send",
]);

export function effectiveRolePreview({
  permissions,
  grants,
  modules,
  superuser,
  access,
  license,
  fieldRules = [],
}: {
  permissions: Permission[];
  grants: Grant[];
  modules: string[];
  superuser: boolean;
  access: "read" | "write" | "none";
  license: "full" | "lite" | "billing";
  fieldRules?: { entity: string; field: string; access: FieldAccess }[];
}) {
  if (license !== "full") return null;
  const scopes = new Map(grants.map((g) => [g.permission_key, g.scope]));
  const enabled = new Set(modules);
  const costRules = new Map(
    fieldRules.filter((rule) => rule.entity === "product").map((rule) => [rule.field, rule.access]),
  );
  return permissions.map((permission) => {
    const cost = isProductCostPermission(permission.key);
    const costWrite = permission.key === costUpdatePermission;
    const scope = superuser
      ? "all"
      : cost
        ? productCostPermissionScope(permission.key, Object.fromEntries(scopes))
        : (scopes.get(permission.key) ?? null);
    const restrictedCost =
      cost &&
      !superuser &&
      (["id", "currency", "unit_cost"].some((field) => costRules.get(field) === "hidden") ||
        (costWrite && costRules.get("unit_cost") === "read"));
    const status =
      access === "none"
        ? "workspaceUnavailable"
        : !enabled.has(permission.module_key)
          ? "moduleUnavailable"
          : !scope
            ? "notGranted"
            : restrictedCost
              ? "fieldRestricted"
              : (costWrite || writeActions.has(permission.action)) && access === "read"
                ? "readOnly"
                : costWrite
                  ? "mfaRequired"
                  : cost ||
                      permission.action === "read" ||
                      permission.action === "export" ||
                      writeActions.has(permission.action)
                    ? "eligible"
                    : "needsReview";
    return {
      key: permission.key,
      module: permission.module_key,
      status,
      scope: permission.supports_scope ? scope : null,
    };
  });
}
