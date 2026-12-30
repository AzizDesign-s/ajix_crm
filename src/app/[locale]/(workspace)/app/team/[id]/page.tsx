import { History, ShieldCheck, TrendingUp, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { DescriptionList, PageHeader } from "@/components/ui/page-header";
import { WorkspaceEmployeeRecordSummary } from "@/features/team/workspace-employee-record-summary";
import { WorkspaceEmployeeRolePreview } from "@/features/team/workspace-employee-role-preview";
import { EmployeeAccountSupport } from "@/features/team/account-support";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { WorkspaceReportingManager } from "@/features/team/workspace-reporting-manager";
import { WorkspaceRestrictedMemberRevoke } from "@/features/team/workspace-restricted-member-revoke";
import { WorkspaceEmployeeWorkload } from "@/features/team/workspace-employee-workload";
import { employeeWorkload, employeePendingTasksHref } from "@/features/team/workspace-employee-workload-model";
import { WorkspaceEmployeeMfaReview } from "@/features/team/workspace-employee-mfa-review";
import { WorkspaceEmployeeDirectoryDetails } from "@/features/team/workspace-employee-directory-details";
import { can, canWrite, scopeOf } from "@/lib/permissions";
import { Link } from "@/i18n/navigation";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

const row = z.object({
  display_name: z.string().nullable(),
  job_title: z.string().nullable(),
  role: z.string(),
  license: z.enum(["full", "lite", "billing"]),
  status: z.enum(["active", "invited", "deactivated"]),
  team: z.string().nullable(),
  department: z.string().nullable(),
  branch: z.string().nullable(),
  scope: z.enum(["own", "manager"]),
});
export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("team") };
}

export default async function EmployeeDirectoryDetail({ params }: { params: Promise<{ id: string; locale: string }> }) {
  const ctx = await getWorkspace();
  const t = await getTranslations("workspaceEmployeeDetail");
  const { id: rawId, locale } = await params;
  const id = z.uuid().safeParse(rawId);
  const result = id.success
    ? await (await createClient()).rpc("workspace_employee_card", { p_org: ctx.organization.id, p_membership: id.data })
    : null;
  const projected = row.safeParse(result?.error ? null : result?.data);
  const employee = projected.success ? projected.data : null;
  const needsTwoStep = !employee && canWrite(ctx, "team.manage") && (await getAccessSummary())?.aal !== "aal2";
  const rolePreviewLabel = await getTranslations("workspaceEffectiveRole");
  // Follow the existing role screen only for a currently readable Full role.
  // This is the role definition, not an assertion of employee-specific grants.
  const roleMembership =
    employee?.status === "active" && employee.license === "full" && id.success && can(ctx, "roles.read")
      ? await (
          await createClient()
        )
          .from("organization_memberships")
          .select("role_id")
          .eq("organization_id", ctx.organization.id)
          .eq("id", id.data)
          .maybeSingle()
      : null;
  const roleId = z.uuid().safeParse(roleMembership?.error ? null : roleMembership?.data?.role_id);
  const roleDefinition = roleId.success
    ? await (
        await createClient()
      )
        .from("organization_roles")
        .select("id,name")
        .eq("organization_id", ctx.organization.id)
        .eq("id", roleId.data)
        .maybeSingle()
    : null;
  const reviewRole =
    !roleDefinition?.error && roleDefinition?.data?.name === employee?.role
      ? z.uuid().safeParse(roleDefinition?.data?.id)
      : null;
  const directoryDetails =
    employee && id.success && employee.license !== "billing"
      ? await (
          await createClient()
        ).rpc("workspace_read_employee_directory_details", { p_org: ctx.organization.id, p_member: id.data })
      : null;
  const workload =
    employee?.status === "active" && employee.license === "full" && id.success && can(ctx, "activities.read")
      ? await (
          await createClient()
        ).rpc("workspace_employee_workload", { p_org: ctx.organization.id, p_membership: id.data })
      : null;
  const recordSummary =
    employee?.status === "active" && employee.license === "full" && id.success
      ? await (
          await createClient()
        ).rpc("workspace_employee_record_summary", { p_org: ctx.organization.id, p_membership: id.data })
      : null;
  const workloadData = workload?.error ? null : workload?.data;
  const workloadMember =
    id.success &&
    (employeeWorkload.safeParse(workloadData).success || (recordSummary && !recordSummary.error && recordSummary.data))
      ? await (
          await createClient()
        )
          .from("organization_memberships")
          .select("user_id,team_id")
          .eq("organization_id", ctx.organization.id)
          .eq("id", id.data)
          .eq("status", "active")
          .eq("license_key", "full")
          .maybeSingle()
      : null;
  const pendingTasksHref = employeePendingTasksHref({
    workload: workloadData,
    viewerId: ctx.userId,
    viewerTeamId: ctx.membership.team_id,
    readScope: scopeOf(ctx, "activities.read"),
    employee: workloadMember?.error ? null : (workloadMember?.data ?? null),
  });
  const auditTarget =
    employee?.scope === "manager" && can(ctx, "audit.read") && !workloadMember?.error
      ? workloadMember?.data?.user_id
      : null;
  const performance =
    employee?.scope === "own" && employee.status === "active" && employee.license === "full"
      ? await (await createClient()).rpc("workspace_personal_performance_available", { p_org: ctx.organization.id })
      : null;
  const reporting =
    employee && id.success
      ? await (
          await createClient()
        ).rpc("workspace_reporting_manager", { p_org: ctx.organization.id, p_staff: id.data })
      : null;
  const restricted =
    employee &&
    id.success &&
    employee.scope === "manager" &&
    employee.status === "active" &&
    employee.license !== "full" &&
    ctx.role.is_superuser &&
    can(ctx, "team.read") &&
    canWrite(ctx, "team.manage") &&
    scopeOf(ctx, "team.manage") === "all"
      ? employee.license
      : null;
  const restrictedPreview =
    restricted && id.success
      ? await (
          await createClient()
        ).rpc("workspace_preview_restricted_member_revoke", {
          p_org: ctx.organization.id,
          p_member: id.data,
          p_expected_license: restricted,
        })
      : null;
  const manager = employee?.scope === "manager" && employee.status === "active" && id.success;
  return (
    <>
      <PageHeader
        title={employee?.display_name ?? t("title")}
        description={t("description")}
        actions={
          employee ? (
            <>
              {auditTarget ? (
                <Link
                  href={"/app/settings/audit?actor_type=user&actor_id=" + encodeURIComponent(auditTarget)}
                  className={buttonClass("outline", "sm")}
                >
                  <History aria-hidden />
                  {(await getTranslations("workspaceEmployeeRecordSummary"))("activityHistory")}
                </Link>
              ) : null}
              {performance?.data === true && !performance.error ? (
                <Link href="/app/performance" className={buttonClass("outline", "sm")}>
                  <TrendingUp aria-hidden />
                  {(await getTranslations("workspacePersonalPerformance"))("title")}
                </Link>
              ) : null}
              {employee.scope === "own" ? (
                <Link href="/app/profile" className={buttonClass("outline", "sm")}>
                  <UserRound aria-hidden />
                  {t("profile")}
                </Link>
              ) : null}
            </>
          ) : undefined
        }
      />
      {!employee ? (
        needsTwoStep ? (
          <EmptyState
            icon={<ShieldCheck />}
            title={t("twoStepTitle")}
            body={t("twoStepBody")}
            action={
              <Link href="/app/profile#security" className={buttonClass("primary")}>
                {t("twoStepAction")}
              </Link>
            }
          />
        ) : (
          <ErrorState title={t("unavailable")} />
        )
      ) : (
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4">
            <Card>
              <CardBody className="space-y-5">
                <div className="flex min-w-0 items-center gap-4">
                  <span aria-hidden>
                    <Avatar name={employee.display_name} size="lg" />
                  </span>
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="text-base font-semibold">{t("workspaceAccess")}</h2>
                    <div className="flex flex-wrap gap-2">
                      <Badge>{t(employee.scope)}</Badge>
                      <StatusBadge status={employee.status} label={t("statuses." + employee.status)} />
                    </div>
                  </div>
                  {reviewRole?.success ? (
                    <Link
                      href={`/app/roles/${reviewRole.data}`}
                      className={buttonClass("ghost", "sm", "ms-auto max-sm:hidden")}
                    >
                      {rolePreviewLabel("title")}
                    </Link>
                  ) : null}
                </div>
                <DescriptionList
                  columns={3}
                  items={[
                    ...(["role", "job_title", "team", "department", "branch"] as const).map((key) => ({
                      label: t(key),
                      value: <bdi>{employee[key] || t("notSet")}</bdi>,
                    })),
                    { label: t("license"), value: t("licenses." + employee.license) },
                  ]}
                />
              </CardBody>
            </Card>
            <WorkspaceEmployeeWorkload raw={workloadData} locale={locale} pendingTasksHref={pendingTasksHref} />
            {employee.status === "active" && employee.license === "full" ? (
              <WorkspaceEmployeeRecordSummary
                raw={recordSummary?.error ? null : recordSummary?.data}
                locale={locale}
                ctx={ctx}
                employee={workloadMember?.error ? null : (workloadMember?.data ?? null)}
              />
            ) : null}
            {reviewRole?.success ? (
              <WorkspaceEmployeeRolePreview ctx={ctx} employee={employee} roleId={reviewRole.data} locale={locale} />
            ) : null}
          </div>
          <div className="min-w-0 space-y-4">
            {id.success && directoryDetails && !directoryDetails.error ? (
              <WorkspaceEmployeeDirectoryDetails employee={id.data} raw={directoryDetails.data} />
            ) : null}
            {id.success ? (
              <WorkspaceReportingManager employee={id.data} raw={reporting?.error ? null : reporting?.data} />
            ) : null}
            {manager ? (
              <>
                <WorkspaceEmployeeMfaReview ctx={ctx} member={id.data} />
                <EmployeeAccountSupport ctx={ctx} member={id.data} locale={locale} />
              </>
            ) : null}
            {restricted && id.success ? (
              <WorkspaceRestrictedMemberRevoke
                member={id.data}
                license={restricted}
                raw={restrictedPreview?.error ? null : restrictedPreview?.data}
              />
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
