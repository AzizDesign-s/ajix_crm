import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { PageHeader } from "@/components/ui/page-header";
import { readMemberPhotos } from "@/features/team/member-photos";
import { WorkspaceInvitationHistory } from "@/features/team/workspace-invitation-history";
import { WorkspaceUnitWorkload } from "@/features/team/workspace-unit-workload";
import { WorkspaceEmployeeDirectoryExport } from "@/features/team/workspace-employee-directory-export";
import { getTranslations } from "next-intl/server";
import { Card, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { employeeDirectoryFilter, filterEmployeeDirectory } from "@/features/team/employee-directory-model";

import { WorkspaceDepartments, type WorkspaceDepartment } from "@/features/team/workspace-departments";
import { WorkspaceOffboardingPreview } from "@/features/team/workspace-offboarding-preview";
import { Button, buttonClass } from "@/components/ui/button";
import { DropdownMenu } from "@/components/ui/overlay";
import { SlidersHorizontal } from "lucide-react";
import { first, type SearchParams } from "@/lib/list-params";
import { getMembers } from "@/features/crm/lookups";
import {
  InviteButton,
  MembersTable,
  ResendInvitationButton,
  RevokeInvitationButton,
  TeamsManager,
  type MemberRow,
} from "@/features/team/components";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { can, canActOnRecord, canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("team");
  return { title: t("title") };
}

type TeamTab = "people" | "invitations" | "leaving" | "structure";

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("team.read");
  const t = await getTranslations("team");
  const raw = await searchParams;
  const directory = employeeDirectoryFilter({
    q: first(raw.q),
    status: first(raw.status),
    team: first(raw.team),
    department: first(raw.department),
    branch: first(raw.branch),
    role: first(raw.role),
    license: first(raw.license),
    view: first(raw.view),
  });
  const search = directory.query;
  const orgId = ctx.organization.id;
  const supabase = await createClient();
  const canManage = canWrite(ctx, "team.manage");
  const canViewHierarchy = can(ctx, "team.manage") && (await getAccessSummary())?.aal === "aal2";
  const verifiedManager = canManage && canViewHierarchy;
  const tc = await getTranslations("common");
  const tb = await getTranslations("workspaceBulkInvitation");
  const te = await getTranslations("workspaceEmployeeDetail");
  const teamScope = scopeOf(ctx, "team.manage");
  const canBulkInvite = verifiedManager && (teamScope === "all" || (teamScope === "team" && ctx.membership.team_id));
  const [
    members,
    { data: memberships, error: membershipsError },
    { data: roles, error: rolesError },
    { data: teams, error: teamsError },
    invitations,
  ] = await Promise.all([
    getMembers(orgId),
    supabase
      .from("organization_memberships")
      .select("id, user_id, role_id, team_id, department_id, branch_id, status, joined_at, job_title, license_key")
      .eq("organization_id", orgId),
    supabase
      .from("organization_roles")
      .select("id, name, rank, is_superuser, archived_at")
      .eq("organization_id", orgId)
      .order("rank", { ascending: false }),
    supabase
      .from("teams")
      .select("id, name, description, leader_id, archived_at, updated_at")
      .eq("organization_id", orgId)
      .order("name"),
    canManage
      ? supabase
          .from("invitations")
          .select("id, email, status, expires_at, role_id")
          .eq("organization_id", orgId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const leaderPermissions = verifiedManager
    ? await supabase.rpc("workspace_leader_manageable_teams", { p_org: orgId })
    : null;
  const manageableLeadership = new Set(
    !leaderPermissions?.error && Array.isArray(leaderPermissions?.data) ? leaderPermissions.data : [],
  );
  const [departments, branches] = await Promise.all([
    supabase.rpc("workspace_departments", { p_org: orgId }),
    canManage
      ? supabase.from("workspace_branches").select("id,name").eq("organization_id", orgId).order("name")
      : Promise.resolve(null),
  ]);
  const departmentList =
    departments.error || !Array.isArray(departments.data) ? null : (departments.data as WorkspaceDepartment[]);
  const departmentById = new Map((canManage ? (departmentList ?? []) : []).map((d) => [d.id, d.name]));
  const branchById = new Map((branches?.error ? [] : (branches?.data ?? [])).map((b) => [b.id, b.name]));
  const departmentOptions = Array.from(departmentById, ([value, label]) => ({ value, label }));
  const branchOptions = Array.from(branchById, ([value, label]) => ({ value, label }));
  const departmentFilterAvailable = canManage && departmentList !== null;
  const branchFilterAvailable = canManage && branches !== null && !branches.error;
  const filterUnavailable = Boolean(
    (directory.department && !departmentFilterAvailable) || (directory.branch && !branchFilterAvailable),
  );
  const directoryLoadError = Boolean(membershipsError || rolesError || teamsError);
  const roleById = new Map((roles ?? []).map((r) => [r.id, r]));
  const teamById = new Map((teams ?? []).map((tm) => [tm.id, tm.name]));
  const memberById = new Map(members.map((m) => [m.user_id, m]));
  const myRank = ctx.role.is_superuser ? 1000 : ctx.role.rank;
  const rows: MemberRow[] = (memberships ?? []).map((m) => {
    const p = memberById.get(m.user_id);
    const role = roleById.get(m.role_id);
    return {
      membership_id: m.id,
      user_id: m.user_id,
      name: p?.name ?? "—",
      email: p?.email ?? "",
      role_id: m.role_id,
      license_key:
        m.license_key === "full" || m.license_key === "lite" || m.license_key === "billing" ? m.license_key : null,
      role_name: role?.name ?? "—",
      team_id: m.team_id,
      department_id: departmentFilterAvailable ? m.department_id : undefined,
      branch_id: branchFilterAvailable ? m.branch_id : undefined,
      department_name: m.department_id ? (departmentById.get(m.department_id) ?? null) : null,
      branch_name: m.branch_id ? (branchById.get(m.branch_id) ?? null) : null,
      team_name: m.team_id ? (teamById.get(m.team_id) ?? null) : null,
      status: m.status,
      joined_at: m.joined_at,
      job_title: m.job_title,
      manageable: canManage && m.license_key === "full" && m.user_id !== ctx.userId && (role?.rank ?? 0) < myRank,
    };
  });
  const visibleRows = filterUnavailable || directoryLoadError ? [] : filterEmployeeDirectory(rows, directory, locale);
  const directoryRoleOptions = Array.from(
    new Map(rows.filter((row) => roleById.has(row.role_id)).map((row) => [row.role_id, row.role_name])),
    ([value, label]) => ({ value, label }),
  ).sort((a, b) => a.label.localeCompare(b.label, locale));
  const assignableRoles = (roles ?? [])
    .filter((r) => !r.archived_at && (ctx.role.is_superuser || r.rank < ctx.role.rank))
    .map((r) => ({ value: r.id, label: r.name }));
  const directoryTeamOptions = (teams ?? []).map((tm) => ({ value: tm.id, label: tm.name }));
  const teamOptions = (teams ?? []).filter((tm) => !tm.archived_at).map((tm) => ({ value: tm.id, label: tm.name }));
  const activeMembers = rows
    .filter((m) => m.status === "active" && m.license_key === "full")
    .map((m) => ({ value: m.user_id, label: m.name }));
  const seats = ctx.subscription?.user_limit
    ? t("seats", { used: ctx.subscription.seats_used, limit: ctx.subscription.user_limit })
    : t("seatsUnlimited", { used: ctx.subscription?.seats_used ?? rows.length });

  // Insights and the reporting hierarchy are tabs of this section; the header keeps the ways to add people.
  const moreInvites = [
    ...(canBulkInvite ? [{ label: tb("title"), href: `/${locale}/app/team/bulk-invitations` }] : []),
    ...(canManage && ctx.role.is_superuser && teamScope === "all"
      ? [
          {
            label: locale === "ar" ? "دعوات المستخدمين المحدودين والفوترة" : "Lite / Billing-only invitations",
            href: `/${locale}/app/team/restricted-invitations`,
          },
        ]
      : []),
  ];
  const tabs = ["people", ...(canManage ? ["invitations", "leaving"] : []), "structure"] as TeamTab[];
  const tab =
    first(raw.offboarding) && canManage ? "leaving" : (tabs.find((key) => key === first(raw.tab)) ?? "people");
  const pending = invitations.data?.length ?? 0;
  return (
    <>
      <PageHeader
        title={t("title")}
        description={seats}
        actions={
          <>
            {moreInvites.length ? (
              <DropdownMenu trigger={<Button variant="outline">{t("moreInvites")}</Button>} items={moreInvites} />
            ) : null}
            {can(ctx, "team.export") && (await getAccessSummary())?.aal === "aal2" ? (
              <WorkspaceEmployeeDirectoryExport />
            ) : null}
            {canManage ? (
              <InviteButton roles={assignableRoles} teams={teamOptions} disabled={ctx.accessLevel !== "write"} />
            ) : null}
          </>
        }
      />
      <SegmentedGroup label={t("title")} className="mb-4">
        {tabs.map((key) => (
          <SegmentLink key={key} active={tab === key} href={"/app/team" + (key === "people" ? "" : "?tab=" + key)}>
            {t(`tab.${key}`)}
            {key === "invitations" && pending ? <span className="tabular text-muted">{pending}</span> : null}
          </SegmentLink>
        ))}
      </SegmentedGroup>
      <div className="grid min-w-0 items-start gap-5">
        <div className="min-w-0 space-y-5 empty:hidden">
          {tab === "people" ? (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader title={t("members")} />
              <form method="get" className="space-y-3 border-b border-border px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="min-w-48 flex-1 max-sm:basis-full">
                    <span className="sr-only">{t("directorySearch")}</span>
                    <Input
                      name="q"
                      type="search"
                      placeholder={t("directorySearch")}
                      maxLength={100}
                      defaultValue={search}
                    />
                  </label>
                  <label className="min-w-0 max-sm:basis-[calc(50%-0.25rem)] sm:w-34">
                    <span className="sr-only">{t("directoryStatus")}</span>
                    <Select
                      name="status"
                      defaultValue={directory.status}
                      placeholder={t("directoryAllStatuses")}
                      options={[
                        { value: "active", label: t("directoryActive") },
                        { value: "deactivated", label: t("directoryInactive") },
                        { value: "invited", label: t("directoryInvited") },
                      ]}
                    />
                  </label>
                  <label className="min-w-0 max-sm:basis-[calc(50%-0.25rem)] sm:w-34">
                    <span className="sr-only">{t("team")}</span>
                    <Select
                      name="team"
                      defaultValue={directory.team}
                      placeholder={t("directoryAllTeams")}
                      options={[{ value: "unassigned", label: t("directoryUnassigned") }, ...directoryTeamOptions]}
                    />
                  </label>
                  <label className="min-w-0 max-sm:basis-[calc(50%-0.25rem)] sm:w-34">
                    <span className="sr-only">{t("role")}</span>
                    <Select
                      name="role"
                      defaultValue={directory.role}
                      placeholder={t("directoryAllRoles")}
                      options={directoryRoleOptions}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" className={buttonClass("outline")}>
                      {t("directoryApply")}
                    </button>
                    {search ||
                    directory.status ||
                    directory.team ||
                    directory.department ||
                    directory.branch ||
                    directory.role ||
                    directory.license ||
                    directory.view !== "auto" ? (
                      <Link href="/app/team" className={buttonClass("ghost")}>
                        {t("directoryReset")}
                      </Link>
                    ) : null}
                  </div>
                </div>
                <details
                  className="group"
                  open={
                    Boolean(directory.license || directory.department || directory.branch) || directory.view !== "auto"
                  }
                >
                  <summary className="inline-flex cursor-pointer items-center gap-2 rounded-md py-1 text-13 font-medium text-primary">
                    <SlidersHorizontal className="size-4" aria-hidden />
                    {tc("moreFilters")}
                  </summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="grid min-w-0 gap-1 text-13 text-muted">
                      {te("license")}
                      <Select
                        name="license"
                        defaultValue={directory.license}
                        placeholder={t("directoryAllLicenses")}
                        options={["full", "lite", "billing"].map((value) => ({
                          value,
                          label: te("licenses." + value),
                        }))}
                      />
                    </label>
                    {departmentFilterAvailable ? (
                      <label className="grid min-w-0 gap-1 text-13 text-muted">
                        {t("directoryDepartment")}
                        <Select
                          name="department"
                          defaultValue={directory.department}
                          placeholder={t("directoryAllDepartments")}
                          options={[{ value: "unassigned", label: t("directoryUnassigned") }, ...departmentOptions]}
                        />
                      </label>
                    ) : null}
                    {branchFilterAvailable ? (
                      <label className="grid min-w-0 gap-1 text-13 text-muted">
                        {t("directoryBranch")}
                        <Select
                          name="branch"
                          defaultValue={directory.branch}
                          placeholder={t("directoryAllBranches")}
                          options={[{ value: "unassigned", label: t("directoryUnassigned") }, ...branchOptions]}
                        />
                      </label>
                    ) : null}
                    <label className="grid min-w-0 gap-1 text-13 text-muted">
                      {t("directoryView")}
                      <Select
                        name="view"
                        defaultValue={directory.view}
                        options={[
                          { value: "auto", label: t("directoryAuto") },
                          { value: "cards", label: t("directoryCards") },
                          { value: "table", label: t("directoryTable") },
                        ]}
                      />
                    </label>
                  </div>
                </details>
                <p className="text-xs text-muted">
                  {directoryLoadError || filterUnavailable
                    ? t("directoryLoadUnavailable")
                    : t("directoryCount", { shown: visibleRows.length, loaded: rows.length })}
                </p>
              </form>
              {directoryLoadError ? (
                <p role="alert" className="px-5 py-4 text-sm text-muted">
                  {t("directoryLoadUnavailable")}
                </p>
              ) : filterUnavailable ? (
                <p role="alert" className="px-5 py-4 text-sm text-muted">
                  {t("directoryFilterUnavailable")}
                </p>
              ) : !visibleRows.length ? (
                <p className="px-5 py-4 text-sm text-muted">
                  {t(rows.length ? "directoryNoMatches" : "directoryEmpty")}
                </p>
              ) : null}
              <MembersTable
                members={visibleRows}
                view={directory.view}
                photos={await readMemberPhotos(ctx.organization.id)}
                detailIds={visibleRows
                  .filter(
                    (person) =>
                      person.user_id === ctx.userId ||
                      (canManage &&
                        (roleById.get(person.role_id)?.rank ?? 0) < myRank &&
                        canActOnRecord(
                          ctx,
                          "team.manage",
                          person.user_id,
                          Boolean(ctx.membership.team_id && person.team_id === ctx.membership.team_id),
                        )),
                  )
                  .map((person) => person.membership_id)}
                roles={assignableRoles}
                teams={teamOptions}
                activeMembers={activeMembers}
                departments={
                  verifiedManager && teamScope === "all" && departmentList !== null
                    ? departmentList.filter((d) => !d.archived_at).map((d) => ({ value: d.id, label: d.name }))
                    : undefined
                }
              />
            </Card>
          ) : null}
          {tab === "leaving" ? (
            <WorkspaceOffboardingPreview
              ctx={ctx}
              people={rows}
              member={first(raw.offboarding)}
              search={search}
              locale={locale}
            />
          ) : null}
          {tab === "invitations" ? (
            <Card>
              <CardHeader title={t("invitations")} />
              <ul className="divide-y divide-border">
                {(invitations.data ?? []).length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                ) : null}
                {(invitations.data ?? []).map(
                  (i: { id: string; email: string; expires_at: string; role_id: string }) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate" dir="ltr">
                          {i.email}
                        </span>
                        <span className="text-xs text-muted">
                          {roleById.get(i.role_id)?.name} · {t("expires")} {formatDate(i.expires_at, locale)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <ResendInvitationButton id={i.id} email={i.email} />
                        <RevokeInvitationButton id={i.id} />
                      </span>
                    </li>
                  ),
                )}
              </ul>
            </Card>
          ) : null}
          {tab === "invitations" ? (
            <WorkspaceInvitationHistory ctx={ctx} verified={verifiedManager} locale={locale} roles={roleById} />
          ) : null}
        </div>
        {tab === "structure" ? (
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2 [&>*]:min-w-0">
            <WorkspaceUnitWorkload ctx={ctx} locale={locale} />
            <WorkspaceDepartments
              departments={
                departments.error || !Array.isArray(departments.data)
                  ? null
                  : (departments.data as WorkspaceDepartment[])
              }
              members={rows.map((row) => ({ id: row.membership_id, name: row.name, active: row.status === "active" }))}
              writable={canManage}
            />
            <Card>
              <CardHeader title={t("teams")} />
              <TeamsManager
                teams={(teams ?? []).map((tm) => ({
                  ...tm,
                  count: rows.filter((r) => r.team_id === tm.id).length,
                  leaderManageable: !tm.archived_at && manageableLeadership.has(tm.id),
                  editable:
                    verifiedManager &&
                    (teamScope === "all" || (teamScope === "team" && ctx.membership.team_id === tm.id)),
                }))}
                members={activeMembers}
                canManage={verifiedManager && teamScope === "all"}
              />
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}
