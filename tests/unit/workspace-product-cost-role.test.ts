import { buildRoleTemplate } from "@/features/roles/role-templates";
import { expect, it } from "vitest";
import { effectiveRolePreview } from "@/features/roles/workspace-effective-role-model";
import {
  costReadPermission,
  costUpdatePermission,
  productCostPermissionScope,
} from "@/features/products/workspace-product-cost-permissions";

const keys = ["products.read", "products.update", costReadPermission, costUpdatePermission];
const permissions = keys.map((key) => ({
  key,
  action: key.split(".")[1]!,
  module_key: "products",
  supports_scope: true,
}));
const context = { permissions, modules: ["products"], superuser: false, access: "write", license: "full" } as const;
function preview() {
  const grants = [
    { permission_key: "products.read", scope: "team" },
    { permission_key: "products.update", scope: "own" },
    { permission_key: costReadPermission, scope: "all" },
    { permission_key: costUpdatePermission, scope: "all" },
  ] as const;
  return { ...context, modules: [...context.modules], grants: [...grants] };
}
it("reports the actual base/cost scope intersection and the MFA requirement", () => {
  expect(effectiveRolePreview(preview())).toEqual(
    expect.arrayContaining([
      { key: costReadPermission, module: "products", scope: "team", status: "eligible" },
      { key: costUpdatePermission, module: "products", scope: "own", status: "mfaRequired" },
    ]),
  );
  expect(
    effectiveRolePreview({ ...preview(), access: "read" })?.find((row) => row.key === costUpdatePermission)?.status,
  ).toBe("readOnly");
  expect(
    effectiveRolePreview({ ...preview(), fieldRules: [{ entity: "product", field: "currency", access: "hidden" }] })
      ?.filter((row) => keys.slice(2).includes(row.key))
      .map((row) => row.status),
  ).toEqual(["fieldRestricted", "fieldRestricted"]);
  expect(productCostPermissionScope(costReadPermission, { "products.read": "all" })).toBeNull();
  expect(
    productCostPermissionScope(costUpdatePermission, {
      "products.read": "all",
      "products.update": "all",
      [costUpdatePermission]: "all",
    }),
  ).toBeNull();
});

it("does not grant private costs when a Finance role is drafted from the default template", () => {
  const defaults = buildRoleTemplate("financeManager", permissions, {}, true);
  expect(defaults["products.read"]).toBe("all");
  expect(defaults[costReadPermission]).toBeUndefined();
  expect(defaults[costUpdatePermission]).toBeUndefined();
});
