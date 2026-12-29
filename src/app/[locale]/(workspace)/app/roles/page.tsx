import { PageHeader } from "@/components/ui/page-header";
import { ArrowRight, Crown, Plus, ShieldCheck, UserRoundCog, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, StatCard } from "@/components/ui/card";
import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { first, type SearchParams } from "@/lib/list-params";
import { filterWorkspaceRoles } from "@/features/roles/workspace-role-search";

import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("roles");
  return { title: t("title") };
}

export default async function RolesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("roles.read");
  const t = await getTranslations("roles");
  const locale = await getLocale();
  const tc = await getTranslations("common");
  const archive = await getTranslations("workspaceRoleArchive");
  const search = await searchParams;
  const q = (first(search.q) ?? "").trim().slice(0, 100);
  const archived = first(search.status) === "archived";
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
  const current = (roles ?? []).filter((r) => !r.archived_at);
  const custom = current.filter((r) => !r.is_system).length;
  const people = memberships && !membershipsError ? memberships.length : null;
  return (
    <div className="space-y-5">
      <PageHeader
        title={t("title")}
        description={t("delegationNote")}
        actions={
          canWrite(ctx, "roles.manage") ? (
            <Link href="/app/roles/new" className={buttonClass("primary")}>
              <Plus aria-hidden />
              {t("new")}
            </Link>
          ) : null
        }
      />
      {rolesError || !roles ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            color="progress"
            icon={<ShieldCheck />}
            label={archive("active")}
            value={formatNumber(current.length, locale)}
            hint={t("customCount", { count: custom })}
          />
          {people !== null ? (
            <StatCard
              color="people"
              icon={<Users />}
              label={t("activePeople")}
              value={formatNumber(people, locale)}
              hint={t("activePeopleHint")}
              detail={{
                name: t("activePeople"),
                measure: t("activePeople"),
                shape: "parts",
                explanation: t("activePeopleHint"),
                points: current
                  .map((r) => ({ label: r.name, value: counts.get(r.id) ?? 0 }))
                  .filter((point) => point.value > 0),
              }}
            />
          ) : null}
        </div>
      )}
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
          <ul className="grid gap-4 p-4 sm:p-5 md:grid-cols-2 2xl:grid-cols-3">
            {visible.map((r) => {
              const Icon = r.is_superuser ? Crown : r.is_system ? ShieldCheck : UserRoundCog;
              const permissions = (r.role_permissions as unknown as { count: number }[])[0]?.count ?? 0;
              return (
                <li key={r.id} className="min-w-0">
                  <Link
                    href={`/app/roles/${r.id}`}
                    className="group flex h-full min-w-0 flex-col gap-4 rounded-xl border border-border bg-surface p-5 transition-[border-color,box-shadow,translate] hover:-translate-y-0.5 hover:border-field hover:shadow-md motion-reduce:hover:translate-y-0"
                  >
                    <span className="flex items-start gap-3">
                      <span
                        aria-hidden
                        className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-foreground [&_svg]:size-5"
                      >
                        <Icon />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base leading-6 font-semibold break-words">
                          <bdi>{r.name}</bdi>
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {r.archived_at ? <Badge>{archive("archivedBadge")}</Badge> : null}
                          <Badge>{r.is_system ? t("system") : t("custom")}</Badge>
                          {r.is_superuser ? <Badge tone="indigo">{t("superuser")}</Badge> : null}
                        </span>
                      </span>
                      <ArrowRight
                        aria-hidden
                        className="mt-1 size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                      />
                    </span>
                    {r.description ? (
                      <span className="line-clamp-2 text-sm text-muted">
                        <bdi>{r.description}</bdi>
                      </span>
                    ) : null}
                    <span className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-13 text-muted">
                      <span>
                        {membershipsError || !memberships
                          ? t("memberCountUnavailable")
                          : t("members", { count: counts.get(r.id) ?? 0 })}
                      </span>
                      <span>{r.is_superuser ? t("allActions") : t("allowedActions", { count: permissions })}</span>
                      <span className="ms-auto tabular-nums">
                        {t("rank")} {formatNumber(r.rank, locale)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
