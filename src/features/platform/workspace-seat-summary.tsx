import { getTranslations } from "next-intl/server";
import { workspaceSeatProgress, workspaceSeatSummary, workspaceSeatWarning } from "./workspace-seat-summary-model";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";

export async function WorkspaceSeatSummary({
  orgId,
  locale,
  scope,
}: {
  orgId: string;
  locale: string;
  scope: "platform" | "workspace";
}) {
  const db = await createClient();
  const { data, error } = await db.rpc(
    scope === "platform" ? "platform_workspace_seat_summary" : "organization_seat_summary",
    { p_org: orgId },
  );
  const report = workspaceSeatSummary.safeParse(data);
  const warning = error ? null : workspaceSeatWarning(data);
  const progress = error ? null : workspaceSeatProgress(data);
  const t = await getTranslations({ locale, namespace: "seatSummary" });
  const format = new Intl.NumberFormat(locale);
  const unavailable = t("unavailable");
  const title = t("title");
  const intro = t("intro");
  return (
    <Card>
      <CardHeader title={title} description={intro} />
      {error || !report.success ? (
        <ErrorState title={unavailable} />
      ) : (
        <CardBody>
          <DescriptionList
            columns={2}
            items={[
              { label: t("active"), value: format.format(report.data.active) },
              { label: t("reserved"), value: format.format(report.data.reserved) },
              {
                label: t("limit"),
                value:
                  report.data.limit === null
                    ? report.data.has_subscription
                      ? t("noLimit")
                      : t("noSubscription")
                    : format.format(report.data.limit),
              },
              {
                label: t("available"),
                value: report.data.available === null ? t("notApplicable") : format.format(report.data.available),
              },
              {
                label: t("overLimit"),
                value: report.data.over_limit === null ? t("notApplicable") : format.format(report.data.over_limit),
              },
            ]}
          />
          {progress ? (
            <div className="mt-4 space-y-1">
              <meter
                className="h-3 w-full"
                min={0}
                max={progress.limit}
                value={progress.meterValue}
                high={progress.limit * 0.8}
                aria-label={title}
              />
              <p className="text-xs text-muted">
                {new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(progress.ratio)}
              </p>
            </div>
          ) : null}
          {warning ? (
            <Alert className="mt-4" tone="warning">
              {warning.state === "over"
                ? t("warningOver", { count: warning.over })
                : t(warning.state === "full" ? "warningFull" : "warningNear")}
            </Alert>
          ) : null}
        </CardBody>
      )}
    </Card>
  );
}
