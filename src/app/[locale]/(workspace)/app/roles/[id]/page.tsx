import { ShieldCheck } from "lucide-react";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { RoleEditor, type FieldRule, type PermissionDef } from "@/features/roles/role-editor";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite, type RecordScope } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function RolePage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("roles.read");
  const t = await getTranslations("roles");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: permissions }, { data: modules }, role] = await Promise.all([
    supabase.from("permissions").select("key, module_key, action, description, supports_scope").order("sort_order"),
    supabase.from("modules").select("key, name, name_ar"),
    isNew
      ? Promise.resolve({ data: null })
      : supabase
          .from("organization_roles")
          .select(
            "id, name, description, rank, is_system, is_superuser, role_permissions(permission_key, scope), field_permissions(entity, field, access)",
          )
          .eq("id", id)
          .maybeSingle(),
  ]);
  if (!isNew && !role.data) notFound();
  const r = role.data as {
    name: string;
    description: string | null;
    rank: number;
    is_system: boolean;
    is_superuser: boolean;
    role_permissions: { permission_key: string; scope: RecordScope }[];
    field_permissions: FieldRule[];
  } | null;
  const editable = canWrite(ctx, "roles.manage") && (ctx.role.is_superuser || (r ? r.rank < ctx.role.rank : true));
  const enabledPerms = ((permissions ?? []) as PermissionDef[]).filter(
    (p) => ["dashboard", "team", "roles", "settings"].includes(p.module_key) || ctx.modules.includes(p.module_key),
  );

  return (
    <div className="mx-auto max-w-6xl min-w-0">
      <WorkspaceAdminHeader
        icon={<ShieldCheck />}
        title={isNew ? t("new") : (r?.name ?? "")}
        breadcrumbs={[{ label: tn("roles"), href: "/app/roles" }, { label: isNew ? t("new") : (r?.name ?? "") }]}
      />
      <RoleEditor
        roleId={isNew ? null : id}
        initial={{
          name: r?.name ?? "",
          description: r?.description ?? "",
          rank: r?.rank ?? Math.max(1, Math.min(ctx.role.rank - 1, 20)),
          grants: Object.fromEntries((r?.role_permissions ?? []).map((p) => [p.permission_key, p.scope])),
          fieldRules: r?.field_permissions ?? [],
          isSystem: r?.is_system ?? false,
          isSuperuser: r?.is_superuser ?? false,
        }}
        permissions={enabledPerms}
        myScopes={ctx.permissions}
        isSuperuser={ctx.role.is_superuser}
        myRank={ctx.role.rank}
        readOnly={!editable}
        modules={Object.fromEntries(
          (modules ?? []).map((m) => [m.key, locale === "ar" && m.name_ar ? m.name_ar : m.name]),
        )}
      />
    </div>
  );
}
