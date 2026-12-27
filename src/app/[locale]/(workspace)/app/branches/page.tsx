import { Building2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { ErrorState } from "@/components/ui/feedback";
import { BranchPipelinesCard } from "@/features/branches/branch-pipelines-card";
import { branchLeadCounts } from "@/features/branches/branch-lead-counts";
import { branchMembershipSummary } from "@/features/branches/branch-membership-summary";
import { WorkspaceBranchHistory } from "@/features/branches/workspace-branch-history";
import { WorkspaceBranches } from "@/features/branches/workspace-branches";
import { TeamSalesTargetPanel } from "@/features/reports/team-sales-target-panel";
import { requirePermission } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { can, canWrite, scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { memberNameMap } from "@/features/crm/lookups";

export default async function BranchesPage() {
  const ctx = await requirePermission("team.read");
  const t = await getTranslations("workspaceBranches");
  const db = await createClient();
  const canManage = canWrite(ctx, "team.manage");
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
    db.rpc("workspace_branch_membership_summary", { p_org: ctx.organization.id }),
    can(ctx, "leads.read")
      ? db.rpc("workspace_branch_lead_counts", { p_org: ctx.organization.id })
      : Promise.resolve(null),
  ]);
  const population = branchMembershipSummary.safeParse(summary.error ? null : summary.data);
  const leads = branchLeadCounts.safeParse(leadSummary?.error ? null : leadSummary?.data);
  return (
    <OptimusCreateFrame title={t("title")} description={t("noScope")} icon={<Building2 />}>
      {branches.error || members?.error ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <WorkspaceBranches
          branches={branches.data ?? []}
          canManage={canManage}
          canManageHours={canManageHours}
          summary={population.success ? population.data : null}
          leadSummary={leads.success ? leads.data : undefined}
          leadSummaryError={Boolean(leadSummary?.error)}
          timezone={ctx.organization.timezone}
          members={(members?.data ?? []).map((m) => {
            const role = m.organization_roles as unknown as { rank: number } | null;
            return {
              id: m.id,
              user_id: m.user_id,
              branch_id: m.branch_id,
              name: names.get(m.user_id) ?? t("employee"),
              manageable: ctx.role.is_superuser || Boolean(role && role.rank < ctx.role.rank),
            };
          })}
        />
      )}
      {!branches.error ? <BranchPipelinesCard ctx={ctx} branches={branches.data ?? []} /> : null}
      {can(ctx, "reports.read") && can(ctx, "deals.read") ? (
        <TeamSalesTargetPanel org={ctx.organization.id} locale={await getLocale()} kind="branch" />
      ) : null}
      {!branches.error && <WorkspaceBranchHistory ctx={ctx} branches={branches.data ?? []} />}
    </OptimusCreateFrame>
  );
}
