import { Building2, Plus, Target, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, StatCard } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { ErrorState } from "@/components/ui/feedback";
import { Breadcrumb, PageHeader } from "@/components/ui/page-header";
import { BranchForm } from "@/features/branches/branch-form";
import { BranchPipelinesCard } from "@/features/branches/branch-pipelines-card";
import { branchLeadCounts } from "@/features/branches/branch-lead-counts";
import { branchMembershipSummary } from "@/features/branches/branch-membership-summary";
import { WorkspaceBranchHistory } from "@/features/branches/workspace-branch-history";
import { WorkspaceBranches } from "@/features/branches/workspace-branches";
import { memberNameMap } from "@/features/crm/lookups";
import { TeamSalesTargetPanel } from "@/features/reports/team-sales-target-panel";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can, canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("workspaceBranches"))("title") };
}

export default async function BranchesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requirePermission("team.read");
  const [t, locale, search] = await Promise.all([getTranslations("workspaceBranches"), getLocale(), searchParams]);
  const db = await createClient();
  const canManage = canWrite(ctx, "team.manage");
  const adding = canManage && first(search.new) === "branch";
  const canManageHours =
    canManage && scopeOf(ctx, "team.manage") === "all" && (await getAccessSummary())?.aal === "aal2";
  const [branches, members, names, summary, leadSummary] = await Promise.all([
    db
      .from("workspace_branches")
      .select("id,code,name,address,timezone,manager_user_id,archived_at,updated_at,business_hours")
      .eq("organization_id", ctx.organization.id)
      .order("name"),
    canManage
      ? db
          .from("organization_memberships")
          .select("id,user_id,branch_id,organization_roles!inner(rank)")
          .eq("organization_id", ctx.organization.id)
          .eq("status", "active")
      : null,
    canManage ? memberNameMap(ctx.organization.id) : new Map<string, string>(),
    adding ? null : db.rpc("workspace_branch_membership_summary", { p_org: ctx.organization.id }),
    can(ctx, "leads.read") && !adding ? db.rpc("workspace_branch_lead_counts", { p_org: ctx.organization.id }) : null,
  ]);
  const people = (members?.data ?? []).map((member) => {
    const role = member.organization_roles as unknown as { rank: number } | null;
    return {
      id: member.id,
      user_id: member.user_id,
      branch_id: member.branch_id,
      name: names.get(member.user_id) ?? t("employee"),
      manageable: ctx.role.is_superuser || Boolean(role && role.rank < ctx.role.rank),
    };
  });

  if (adding)
    return (
      <OptimusCreateFrame
        buddy
        title={t("new")}
        breadcrumbs={<Breadcrumb items={[{ label: t("title"), href: "/app/branches" }, { label: t("new") }]} />}
      >
        <Card>
          <CardBody>
            {members?.error ? (
              <ErrorState title={t("unavailable")} />
            ) : (
              <BranchForm members={people} timezone={ctx.organization.timezone} />
            )}
          </CardBody>
        </Card>
      </OptimusCreateFrame>
    );

  const population = branchMembershipSummary.safeParse(summary?.error ? null : summary?.data);
  const leads = branchLeadCounts.safeParse(leadSummary?.error ? null : leadSummary?.data);
  const rows = branches.data ?? [];
  const active = rows.filter((branch) => !branch.archived_at);
  const branchName = new Map(rows.map((branch) => [branch.id, branch.name]));
  const number = (value: number) => formatNumber(value, locale);
  const placed = population.success ? population.data.branches.reduce((sum, row) => sum + row.activeMembers, 0) : 0;
  const branchLeads = leads.success
    ? leads.data.branches.reduce((sum, row) => sum + row.activeLeads + row.ownerLeads, 0)
    : 0;
  const leadsOutside = leads.success ? (leads.data.withoutAny ?? leads.data.unassigned) : null;
  const scopes = { own: "Own", team: "Team", all: "All" } as const;
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("noScope")}
        actions={
          canManage ? (
            <Link href="/app/branches?new=branch" className={buttonClass("primary")}>
              <Plus aria-hidden />
              {t("new")}
            </Link>
          ) : null
        }
      />
      {branches.error || members?.error ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <>
          <section className="space-y-3">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard
                color="progress"
                icon={<Building2 />}
                label={t("activeBranches")}
                value={number(active.length)}
                hint={t("archivedCount", { count: rows.length - active.length })}
              />
              {population.success ? (
                <StatCard
                  color="people"
                  icon={<Users />}
                  label={t("placedMembers")}
                  value={number(placed)}
                  hint={
                    population.data.unassigned === null
                      ? undefined
                      : t("withoutBranch", { count: population.data.unassigned })
                  }
                  detail={{
                    name: t("placedMembers"),
                    measure: t("members"),
                    shape: "parts",
                    explanation: t("membershipHelp"),
                    points: population.data.branches.flatMap((row) =>
                      row.activeMembers
                        ? [{ label: branchName.get(row.branchId) ?? t("branch"), value: row.activeMembers }]
                        : [],
                    ),
                  }}
                />
              ) : null}
              {leads.success ? (
                <StatCard
                  color="money"
                  icon={<Target />}
                  label={t("placedLeads")}
                  value={number(branchLeads)}
                  hint={leadsOutside === null ? undefined : t("withoutBranch", { count: leadsOutside })}
                  detail={{
                    name: t("placedLeads"),
                    measure: t("leads"),
                    shape: "parts",
                    explanation: t("leadCountsHint"),
                    points: leads.data.branches.flatMap((row) =>
                      row.activeLeads + row.ownerLeads
                        ? [
                            {
                              label: branchName.get(row.branchId) ?? t("branch"),
                              value: row.activeLeads + row.ownerLeads,
                            },
                          ]
                        : [],
                    ),
                  }}
                />
              ) : null}
            </div>
            {!population.success ? (
              <p role="status" className="text-sm text-muted">
                {t("membershipUnavailable")}
              </p>
            ) : null}
            {leadSummary && !leads.success ? (
              <p role="status" className="text-sm text-muted">
                {t("leadCountsUnavailable")}
              </p>
            ) : null}
            {population.success || leads.success ? (
              <Disclosure label={t("howCounted")}>
                <ul className="max-w-[70ch] list-disc space-y-1 ps-5 text-sm text-muted">
                  {population.success ? (
                    <>
                      <li>
                        {t(`membership${scopes[population.data.scope]}`)}. {t("membershipHelp")}
                      </li>
                      {population.data.hasMore ? <li>{t("membershipLimited")}</li> : null}
                    </>
                  ) : null}
                  {leads.success ? (
                    <>
                      <li>
                        {t(`leadCounts${scopes[leads.data.scope]}`)}. {t("leadCountsHint")}
                      </li>
                      {leads.data.hasMore ? <li>{t("leadCountsLimit")}</li> : null}
                    </>
                  ) : null}
                </ul>
              </Disclosure>
            ) : null}
          </section>
          <WorkspaceBranches
            branches={rows}
            canManage={canManage}
            canManageHours={canManageHours}
            summary={population.success ? population.data : null}
            leadSummary={leads.success ? leads.data : undefined}
            timezone={ctx.organization.timezone}
            members={people}
          />
        </>
      )}
      {!branches.error ? <BranchPipelinesCard ctx={ctx} branches={rows} /> : null}
      {can(ctx, "reports.read") && can(ctx, "deals.read") ? (
        <TeamSalesTargetPanel org={ctx.organization.id} locale={locale} kind="branch" />
      ) : null}
      {!branches.error && <WorkspaceBranchHistory ctx={ctx} branches={rows} />}
    </div>
  );
}
