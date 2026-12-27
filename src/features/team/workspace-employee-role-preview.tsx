import "server-only";
import { WorkspaceEffectiveRole } from "@/features/roles/workspace-effective-role";
import { createClient } from "@/lib/supabase/server";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { employeeRolePreviewDefinition } from "./workspace-employee-role-preview-model";

/** Uses the already RLS-authorized active Full member and their exact assigned role, never an assumed role by name. */
export async function WorkspaceEmployeeRolePreview({
  ctx,
  employee,
  roleId,
  locale,
}: {
  ctx: WorkspaceContext;
  employee: { role: string; status: string; license: string };
  roleId: string;
  locale: string;
}) {
  if (!can(ctx, "roles.read") || employee.status !== "active" || employee.license !== "full") return null;
  const db = await createClient();
  const [role, catalogue, modules] = await Promise.all([
    db
      .from("organization_roles")
      .select(
        "id,name,is_superuser,archived_at,role_permissions(permission_key,scope),field_permissions(entity,field,access)",
      )
      .eq("organization_id", ctx.organization.id)
      .eq("id", roleId)
      .maybeSingle(),
    db.from("permissions").select("key,module_key,action,supports_scope").order("sort_order"),
    db.from("modules").select("key,name,name_ar"),
  ]);
  const definition =
    role.error || catalogue.error
      ? null
      : employeeRolePreviewDefinition(ctx, employee, roleId, role.data, catalogue.data);
  return (
    <WorkspaceEffectiveRole
      definition={definition}
      moduleNames={Object.fromEntries(
        (modules.error ? [] : (modules.data ?? [])).map((module) => [
          module.key,
          locale === "ar" && module.name_ar ? module.name_ar : module.name,
        ]),
      )}
    />
  );
}
