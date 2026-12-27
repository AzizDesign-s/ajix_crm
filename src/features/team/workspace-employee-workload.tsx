import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";
import { employeeWorkload } from "./workspace-employee-workload-model";
export async function WorkspaceEmployeeWorkload({
  raw,
  locale,
  pendingTasksHref,
}: {
  raw: unknown;
  locale: string;
  pendingTasksHref?: string | null;
}) {
  const t = await getTranslations("workspaceEmployeeWorkload");
  const result = employeeWorkload.safeParse(raw);
  return (
    <Card>
      <CardHeader
        title={t("title")}
        actions={
          result.success && pendingTasksHref ? (
            <Link href={pendingTasksHref} className={buttonClass("outline", "sm")}>
              {t("viewPending")}
            </Link>
          ) : undefined
        }
      />
      <CardBody className="space-y-3">
        {result.success ? (
          <>
            <p className="text-xs text-muted">{t("description")}</p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(["pending", "overdue", "completed"] as const).map((key) => (
                <div key={key} className="rounded-md border border-border p-3">
                  <dt className="text-xs text-muted">{t(key)}</dt>
                  <dd className="tabular mt-1 text-xl font-semibold">
                    {result.data[key] === null ? t("notAvailable") : formatNumber(result.data[key], locale)}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="text-sm text-muted">{t("notAvailable")}</p>
        )}
      </CardBody>
    </Card>
  );
}
