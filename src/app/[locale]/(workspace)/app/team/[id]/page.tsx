import { WorkspaceEmployeeRecordSummary } from "@/features/team/workspace-employee-record-summary";
import { WorkspaceEmployeeRolePreview } from "@/features/team/workspace-employee-role-preview";
import { EmployeeAccountSupport } from "@/features/team/account-support";
import { UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { WorkspaceReportingManager } from "@/features/team/workspace-reporting-manager";
import { WorkspaceRestrictedMemberRevoke } from "@/features/team/workspace-restricted-member-revoke";
import { WorkspaceEmployeeWorkload } from "@/features/team/workspace-employee-workload";
import { employeeWorkload, employeePendingTasksHref } from "@/features/team/workspace-employee-workload-model";
import { WorkspaceEmployeeMfaReview } from "@/features/team/workspace-employee-mfa-review";
import { WorkspaceEmployeeDirectoryDetails } from "@/features/team/workspace-employee-directory-details";
import { can, canWrite, scopeOf } from "@/lib/permissions";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";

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
  return (
    <>
      <WorkspaceAdminHeader
        icon={<UserRound />}
        title={employee?.display_name ?? t("title")}
        description={t("description")}
        actions={
          <Link href="/app/team" className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
      {!employee ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader title={t("workspaceAccess")} />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge>{t(employee.scope)}</Badge>
                <StatusBadge status={employee.status} label={t("statuses." + employee.status)} />
              </div>
              <dl className="grid gap-4 sm:grid-cols-2">
                {(["role", "job_title", "team", "department", "branch"] as const).map((key) => (
                  <div key={key}>
                    <dt className="text-xs text-muted">{t(key)}</dt>
                    <dd className="mt-1 text-sm break-words">
                      <bdi>{employee[key] || t("notSet")}</bdi>
                    </dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-muted">{t("license")}</dt>
                  <dd className="mt-1 text-sm">{t("licenses." + employee.license)}</dd>
                </div>
              </dl>
              {reviewRole?.success ? (
                <Link href={`/app/roles/${reviewRole.data}`} className={buttonClass("outline", "sm")}>
                  {rolePreviewLabel("title")}
                </Link>
              ) : null}
            </CardBody>
          </Card>
          {reviewRole?.success ? (
            <WorkspaceEmployeeRolePreview ctx={ctx} employee={employee} roleId={reviewRole.data} locale={locale} />
          ) : null}
          {id.success && directoryDetails && !directoryDetails.error ? (
            <WorkspaceEmployeeDirectoryDetails employee={id.data} raw={directoryDetails.data} />
          ) : null}
          {employee.scope === "manager" && employee.status === "active" && id.success ? (
            <>
              <WorkspaceEmployeeMfaReview ctx={ctx} member={id.data} />
              <EmployeeAccountSupport ctx={ctx} member={id.data} locale={locale} />
            </>
          ) : null}
          {id.success ? (
            <WorkspaceReportingManager employee={id.data} raw={reporting?.error ? null : reporting?.data} />
          ) : null}
          {restricted && id.success ? (
            <WorkspaceRestrictedMemberRevoke
              member={id.data}
              license={restricted}
              raw={restrictedPreview?.error ? null : restrictedPreview?.data}
            />
          ) : null}
          <WorkspaceEmployeeWorkload raw={workloadData} locale={locale} pendingTasksHref={pendingTasksHref} />
          {employee.status === "active" && employee.license === "full" ? (
            <WorkspaceEmployeeRecordSummary
              raw={recordSummary?.error ? null : recordSummary?.data}
              locale={locale}
              ctx={ctx}
              employee={workloadMember?.error ? null : (workloadMember?.data ?? null)}
            />
          ) : null}
          {auditTarget ? (
            <Link
              href={"/app/settings/audit?actor_type=user&actor_id=" + encodeURIComponent(auditTarget)}
              className={buttonClass("outline", "sm")}
            >
              {(await getTranslations("workspaceEmployeeRecordSummary"))("activityHistory")}
            </Link>
          ) : null}
          {performance?.data === true && !performance.error ? (
            <Link href="/app/performance" className={buttonClass("outline", "sm")}>
              {(await getTranslations("workspacePersonalPerformance"))("title")}
            </Link>
          ) : null}
          {employee.scope === "own" && (
            <Link href="/app/profile" className={buttonClass("outline", "sm")}>
              {t("profile")}
            </Link>
          )}
        </div>
      )}
    </>
  );
}
