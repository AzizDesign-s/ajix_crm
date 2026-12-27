import { getLocale } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, canWrite, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { employeeMfaReview } from "./workspace-employee-mfa-review-model";

export async function WorkspaceEmployeeMfaReview({ ctx, member }: { ctx: WorkspaceContext; member?: string }) {
  if (
    !ctx.role.is_superuser ||
    !can(ctx, "team.read") ||
    !canWrite(ctx, "team.manage") ||
    scopeOf(ctx, "team.manage") !== "all"
  )
    return null;
  const locale = await getLocale();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const result = await (
    await createClient()
  ).rpc("workspace_employee_mfa_review", { p_org: ctx.organization.id, p_member: member ?? null });
  const data = employeeMfaReview(result.error ? null : result.data, member ? "member" : "summary");
  const number = new Intl.NumberFormat(locale);
  return (
    <Card>
      <CardHeader
        title={t("Employee MFA enrollment", "تسجيل المصادقة متعددة العوامل للموظفين")}
        description={t(
          "Verified factor enrollment for active workspace members.",
          "تسجيل عامل تحقق معتمد لأعضاء مساحة العمل النشطين.",
        )}
      />
      <CardBody className="space-y-4">
        {!data ? (
          <p role="status" className="text-sm text-muted">
            {t(
              "Enrollment review unavailable. Sign in with verified MFA and check your administrator access.",
              "مراجعة التسجيل غير متاحة. سجّل الدخول بمصادقة متعددة العوامل معتمدة وتحقق من صلاحيات المسؤول.",
            )}
          </p>
        ) : data.kind === "member" ? (
          <Badge tone={data.verified ? "green" : "slate"}>
            {data.verified
              ? t("Verified factor recorded", "يوجد عامل تحقق معتمد")
              : t("No verified factor recorded", "لا يوجد عامل تحقق معتمد مسجّل")}
          </Badge>
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  [t("Active members", "الأعضاء النشطون"), data.total],
                  [t("Verified factor", "عامل تحقق معتمد"), data.verified],
                  [t("No verified factor", "دون عامل تحقق معتمد"), data.without_verified],
                ] as const
              ).map(([label, count]) => (
                <div key={label} className="rounded-lg border border-border p-3">
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="tabular mt-1 text-xl font-semibold">{number.format(count)}</dd>
                </div>
              ))}
            </dl>
            <Link href="/app/team" className={buttonClass("outline", "sm")}>
              {t("Review employee details", "مراجعة تفاصيل الموظفين")}
            </Link>
          </>
        )}
        <p className="text-xs leading-relaxed text-muted">
          {t(
            "Enrollment is account-level metadata. It does not establish current MFA session assurance, active sessions, or login history.",
            "التسجيل بيانات على مستوى الحساب. لا يثبت مستوى تحقق الجلسة الحالية أو الجلسات النشطة أو سجل تسجيل الدخول.",
          )}
        </p>
      </CardBody>
    </Card>
  );
}
