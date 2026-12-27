import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";
import {
  employeeRecordSummary,
  employeeAssignedHref,
  type EmployeeRecordKind,
} from "./workspace-employee-record-summary-model";
import { scopeOf, type WorkspaceContext } from "@/lib/permissions";
export async function WorkspaceEmployeeRecordSummary({
  raw,
  locale,
  ctx,
  employee,
}: {
  raw: unknown;
  locale: string;
  ctx: WorkspaceContext;
  employee: { user_id: string; team_id: string | null } | null;
}) {
  const t = await getTranslations("workspaceEmployeeRecordSummary"),
    n = await getTranslations("nav");
  const result = employeeRecordSummary.safeParse(raw);
  if (!result.success)
    return (
      <Card className="lg:col-span-2">
        <CardHeader title={t("assignedTitle")} />
        <CardBody>
          <p role="status" className="text-sm text-muted">
            {t("summaryUnavailable")}
          </p>
        </CardBody>
      </Card>
    );
  const assigned = (Object.keys(result.data.assigned) as EmployeeRecordKind[]).filter(
    (kind) => result.data.assigned[kind] !== null,
  );
  const performance = (
    Object.entries(result.data.performance) as [keyof typeof result.data.performance, number | null][]
  ).filter(([, value]) => value !== null);
  if (!assigned.length && !performance.length)
    return (
      <Card className="lg:col-span-2">
        <CardHeader title={t("assignedTitle")} />
        <CardBody>
          <p className="text-sm text-muted">{t("summaryNoAccess")}</p>
        </CardBody>
      </Card>
    );
  return (
    <div className="space-y-4 lg:col-span-2">
      {assigned.length ? (
        <Card>
          <CardHeader title={t("assignedTitle")} description={t("assignedDescription")} />
          <CardBody>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {assigned.map((kind) => {
                const href = employeeAssignedHref(
                  kind,
                  ctx.userId,
                  ctx.membership.team_id,
                  scopeOf(ctx, kind + ".read"),
                  employee,
                );
                return (
                  <div key={kind} className="rounded-md border border-border p-3">
                    <dt className="text-xs text-muted">{n(kind)}</dt>
                    <dd className="tabular mt-1 text-xl font-semibold">
                      {formatNumber(result.data.assigned[kind]!, locale)}
                    </dd>
                    {href ? (
                      <Link href={href} className={buttonClass("ghost", "sm")}>
                        {t("viewRecords")}
                      </Link>
                    ) : null}
                  </div>
                );
              })}
            </dl>
          </CardBody>
        </Card>
      ) : null}
      {performance.length ? (
        <Card>
          <CardHeader title={t("performanceTitle")} description={t("performanceDescription")} />
          <CardBody>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {performance.map(([key, value]) => (
                <div key={key} className="rounded-md border border-border p-3">
                  <dt className="text-xs text-muted">{t(key)}</dt>
                  <dd className="tabular mt-1 text-xl font-semibold">{formatNumber(value!, locale)}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
