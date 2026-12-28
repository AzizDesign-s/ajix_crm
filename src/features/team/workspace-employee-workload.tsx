import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { Figures } from "@/components/ui/figures";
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
            <Figures
              items={(["pending", "overdue", "completed"] as const).map((key) => ({
                label: t(key),
                value: result.data[key] === null ? t("notAvailable") : formatNumber(result.data[key], locale),
                tone: key === "overdue" && result.data[key] ? "danger" : undefined,
              }))}
            />
          </>
        ) : (
          <p className="text-sm text-muted">{t("notAvailable")}</p>
        )}
      </CardBody>
    </Card>
  );
}
