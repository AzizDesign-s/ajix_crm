import { PageHeader } from "@/components/ui/page-header";
import { WorkspaceRoleArchive } from "@/features/roles/workspace-role-archive";
import { mayArchiveRole } from "@/features/roles/workspace-role-archive-model";
import { Copy } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { draftWorkspaceRole, mayDraftRole } from "@/features/roles/workspace-role-draft";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { go } from "@/lib/auth/redirect";
import { first, type SearchParams } from "@/lib/list-params";
import { z } from "zod";
import { notFound } from "next/navigation";

import { mayReadProductCost, mayUpdateProductCost } from "@/features/products/workspace-product-cost-permissions";
import { WorkspaceEffectiveRole } from "@/features/roles/workspace-effective-role";
import { WorkspaceRoleHistory } from "@/features/roles/workspace-role-history";
import { RoleEditor, type FieldRule, type PermissionDef } from "@/features/roles/role-editor";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite, type RecordScope } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("roles") };
}

export default async function RolePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, id } = await params;
  const ctx = await requirePermission("roles.read");
  const t = await getTranslations("roles");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const isNew = id === "new";
  const sourceId = isNew ? first((await searchParams).from) : undefined;
  const canDraft = canWrite(ctx, "roles.manage") && (await getAccessSummary())?.aal === "aal2";
  if (sourceId !== undefined && !canDraft) return go("/unauthorized");
  if (sourceId !== undefined && !z.uuid().safeParse(sourceId).success) notFound();
  const td = await getTranslations("workspaceRoleDraft");
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ data: permissions, error: permissionsError }, { data: modules }, role] = await Promise.all([
    supabase.from("permissions").select("key, module_key, action, description, supports_scope").order("sort_order"),
    supabase.from("modules").select("key, name, name_ar"),
    isNew && sourceId === undefined
      ? Promise.resolve({ data: null })
      : supabase
          .from("organization_roles")
          .select(
            "id, name, description, rank, is_system, is_superuser, archived_at, updated_at, role_permissions(permission_key, scope), field_permissions(entity, field, access)",
          )
          .eq("id", sourceId ?? id)
          .eq("organization_id", ctx.organization.id)
          .maybeSingle(),
  ]);
  if (!isNew && !role.data) notFound();
  const r = role.data as {
    id: string;
    name: string;
    description: string | null;
    rank: number;
    is_system: boolean;
    is_superuser: boolean;
    archived_at: string | null;
    updated_at: string;
    role_permissions: { permission_key: string; scope: RecordScope }[];
    field_permissions: FieldRule[];
  } | null;
  const editable =
    canWrite(ctx, "roles.manage") &&
    !r?.archived_at &&
    (isNew || ctx.role.is_superuser || (r ? r.rank < ctx.role.rank : true));
  const enabledPerms = ((permissions ?? []) as PermissionDef[]).filter(
    (p) => ["dashboard", "team", "roles", "settings"].includes(p.module_key) || ctx.modules.includes(p.module_key),
  );

  const draft =
    sourceId !== undefined && r && !r.archived_at && !permissionsError && permissions
      ? draftWorkspaceRole(r, ctx, enabledPerms)
      : null;
  const draftUnavailable = sourceId !== undefined && !draft;
  return (
    <div className="min-w-0">
      <PageHeader
        title={sourceId !== undefined ? td("title") : isNew ? t("new") : (r?.name ?? "")}
        actions={
          !isNew && r && !r.archived_at && canDraft && mayDraftRole(r, ctx.role) ? (
            <Link href={`/app/roles/new?from=${r.id}`} className={buttonClass("outline", "sm")}>
              <Copy />
              {td("action")}
            </Link>
          ) : undefined
        }
        breadcrumbs={[{ label: tn("roles"), href: "/app/roles" }, { label: isNew ? t("new") : (r?.name ?? "") }]}
      />
      {draft ? (
        <div className="mb-5 space-y-2">
          <Alert>{td("source", { name: draft.sourceName })}</Alert>
          {draft.omittedGrants ? <Alert tone="warning">{td("omitted", { count: draft.omittedGrants })}</Alert> : null}
        </div>
      ) : null}
      {draftUnavailable ? (
        <ErrorState title={td("unavailable")} />
      ) : (
        <RoleEditor
          key={sourceId ?? id}
          fromDraft={sourceId !== undefined}
          costDelegationMfa={
            canDraft && mayReadProductCost(ctx) && (ctx.role.is_superuser || ctx.permissions["roles.manage"] === "all")
          }
          costDelegationCanWrite={mayUpdateProductCost(ctx)}
          roleId={isNew ? null : id}
          initial={
            draft
              ? { ...draft, name: td("name", { name: draft.sourceName }).slice(0, 80) }
              : {
                  name: r?.name ?? "",
                  description: r?.description ?? "",
                  rank: r?.rank ?? Math.max(1, Math.min(ctx.role.rank - 1, 20)),
                  grants: Object.fromEntries((r?.role_permissions ?? []).map((p) => [p.permission_key, p.scope])),
                  fieldRules: r?.field_permissions ?? [],
                  isSystem: r?.is_system ?? false,
                  isSuperuser: r?.is_superuser ?? false,
                }
          }
          permissions={enabledPerms}
          myScopes={ctx.permissions}
          myRules={ctx.fieldPermissions as FieldRule[]}
          isSuperuser={ctx.role.is_superuser}
          myRank={ctx.role.rank}
          readOnly={!editable}
          modules={Object.fromEntries(
            (modules ?? []).map((m) => [m.key, locale === "ar" && m.name_ar ? m.name_ar : m.name]),
          )}
        />
      )}
      {!isNew && r && (
        <div className="mt-6">
          <WorkspaceEffectiveRole
            definition={
              permissionsError || !permissions
                ? null
                : {
                    permissions,
                    grants: r.role_permissions ?? [],
                    modules: ctx.modules,
                    superuser: r.is_superuser,
                    access: ctx.accessLevel,
                    license: "full",
                    fieldRules: r.field_permissions ?? [],
                  }
            }
            moduleNames={Object.fromEntries(
              (modules ?? []).map((m) => [m.key, locale === "ar" && m.name_ar ? m.name_ar : m.name]),
            )}
          />
        </div>
      )}
      {!isNew && r && <WorkspaceRoleHistory ctx={ctx} roleId={r.id} locale={locale} />}
      {!isNew && r && mayArchiveRole(ctx, r, (await getAccessSummary())?.aal) ? (
        <WorkspaceRoleArchive id={r.id} archived={Boolean(r.archived_at)} expected={r.updated_at} />
      ) : null}
    </div>
  );
}
