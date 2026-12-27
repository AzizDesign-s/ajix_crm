import { WorkspaceAdminHeader } from "../workspace-admin-header";
import { GitCompareArrows, Plus, ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { first, type SearchParams } from "@/lib/list-params";
import { filterWorkspaceRoles } from "@/features/roles/workspace-role-search";

import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("roles");
  return { title: t("title") };
}

export default async function RolesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("roles.read");
  const t = await getTranslations("roles");
  const tr = await getTranslations("workspaceRoleComparison");
  const tc = await getTranslations("common");
  const archive = await getTranslations("workspaceRoleArchive");
  const search = await searchParams;
  const q = (first(search.q) ?? "").trim().slice(0, 100);
  const archived = first(search.status) === "archived";
  const canCompare = can(ctx, "roles.manage") && (await getAccessSummary())?.aal === "aal2";
  const supabase = await createClient();
  const [{ data: roles, error: rolesError }, { data: memberships, error: membershipsError }] = await Promise.all([
    supabase
      .from("organization_roles")
      .select("id, name, description, is_system, is_superuser, rank, archived_at, role_permissions(count)")
      .eq("organization_id", ctx.organization.id)
      .order("rank", { ascending: false }),
    supabase
      .from("organization_memberships")
      .select("role_id")
      .eq("organization_id", ctx.organization.id)
      .eq("status", "active"),
  ]);
  const counts = new Map<string, number>();
  for (const m of memberships ?? []) counts.set(m.role_id, (counts.get(m.role_id) ?? 0) + 1);
  const visible = filterWorkspaceRoles(
    (roles ?? []).filter((r) => Boolean(r.archived_at) === archived),
    q,
  );
  return (
    <>
      <WorkspaceAdminHeader
        icon={<ShieldCheck />}
        title={t("title")}
        description={t("delegationNote")}
        actions={
          <>
            {canCompare ? (
              <Link href="/app/roles/compare" className={buttonClass("outline", "sm")}>
                <GitCompareArrows />
                {tr("title")}
              </Link>
            ) : null}
            {canWrite(ctx, "roles.manage") ? (
              <Link href="/app/roles/new" className={buttonClass("primary")}>
                <Plus />
                {t("new")}
              </Link>
            ) : null}
          </>
        }
      />
      <Card>
        <AdminListToolbar
          searchPlaceholder={t("searchRoles")}
          resultCount={rolesError ? undefined : visible.length}
          filters={[
            {
              key: "status",
              label: archive("active"),
              options: [
                { value: "active", label: archive("active") },
                { value: "archived", label: archive("archived") },
              ],
            },
          ]}
        />
        {rolesError || !roles ? (
          <ErrorState title={t("loadRolesError")} />
        ) : visible.length === 0 ? (
          <EmptyState
            title={q ? t("noMatchingRoles") : tc("noData")}
            action={
              q ? (
                <Link href="/app/roles" className={buttonClass("outline", "sm")}>
                  {t("clearRoleSearch")}
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/app/roles/${r.id}`}
                  className="group flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-muted/50 sm:flex-nowrap sm:px-6"
                >
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <ShieldCheck className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {r.name}
                      {r.archived_at ? <Badge>{archive("archivedBadge")}</Badge> : null}
                      {r.is_system ? <Badge>{t("system")}</Badge> : null}
                      {r.is_superuser ? <Badge tone="indigo">{t("superuser")}</Badge> : null}
                    </span>
                    <span className="block truncate text-xs text-muted">{r.description}</span>
                  </span>
                  <span className="ms-auto text-xs text-muted">
                    {t("rank")} {r.rank} ·{" "}
                    {membershipsError || !memberships
                      ? t("memberCountUnavailable")
                      : t("members", { count: counts.get(r.id) ?? 0 })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
