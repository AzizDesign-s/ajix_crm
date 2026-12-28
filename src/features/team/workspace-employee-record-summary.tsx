import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { Figures } from "@/components/ui/figures";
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
      <Card>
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
      <Card>
        <CardHeader title={t("assignedTitle")} />
        <CardBody>
          <p className="text-sm text-muted">{t("summaryNoAccess")}</p>
        </CardBody>
      </Card>
    );
  return (
    <div className="space-y-4">
      {assigned.length ? (
        <Card>
          <CardHeader title={t("assignedTitle")} description={t("assignedDescription")} />
          <CardBody>
            <Figures
              items={assigned.map((kind) => {
                const href = employeeAssignedHref(
                  kind,
                  ctx.userId,
                  ctx.membership.team_id,
                  scopeOf(ctx, kind + ".read"),
                  employee,
                );
                return {
                  label: n(kind),
                  value: formatNumber(result.data.assigned[kind]!, locale),
                  note: href ? (
                    <Link href={href} className="inline-block py-1 text-primary hover:underline">
                      {t("viewRecords")}
                    </Link>
                  ) : undefined,
                };
              })}
            />
          </CardBody>
        </Card>
      ) : null}
      {performance.length ? (
        <Card>
          <CardHeader title={t("performanceTitle")} description={t("performanceDescription")} />
          <CardBody>
            <Figures
              items={performance.map(([key, value]) => ({ label: t(key), value: formatNumber(value!, locale) }))}
            />
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
