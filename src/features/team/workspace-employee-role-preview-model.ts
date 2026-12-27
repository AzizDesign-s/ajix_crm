import { z } from "zod";
import { can, type WorkspaceContext } from "@/lib/permissions";
import type { effectiveRolePreview } from "@/features/roles/workspace-effective-role-model";

const roleShape = z.object({
  id: z.uuid(),
  name: z.string(),
  is_superuser: z.boolean(),
  archived_at: z.string().nullable(),
  role_permissions: z.array(z.object({ permission_key: z.string(), scope: z.enum(["own", "team", "all"]) })),
  field_permissions: z.array(
    z.object({ entity: z.string(), field: z.string(), access: z.enum(["hidden", "read", "edit"]) }),
  ),
});
const catalogueShape = z.array(
  z.object({ key: z.string(), module_key: z.string(), action: z.string(), supports_scope: z.boolean() }),
);
export function employeeRolePreviewDefinition(
  ctx: WorkspaceContext,
  employee: { role: string; status: string; license: string },
  roleId: string,
  rawRole: unknown,
  rawCatalogue: unknown,
): Parameters<typeof effectiveRolePreview>[0] | null {
  const role = roleShape.safeParse(rawRole),
    catalogue = catalogueShape.safeParse(rawCatalogue);
  if (
    !can(ctx, "roles.read") ||
    employee.status !== "active" ||
    employee.license !== "full" ||
    !role.success ||
    !catalogue.success ||
    catalogue.data.length === 0 ||
    role.data.id !== roleId ||
    role.data.name !== employee.role ||
    role.data.archived_at !== null
  )
    return null;
  return {
    permissions: catalogue.data,
    grants: role.data.role_permissions,
    modules: ctx.modules,
    superuser: role.data.is_superuser,
    access: ctx.accessLevel,
    license: "full",
    fieldRules: role.data.field_permissions,
  };
}
