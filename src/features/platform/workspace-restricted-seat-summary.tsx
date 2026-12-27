import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";
import { getAccessSummary } from "@/lib/auth/session";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { restrictedSeatSummary, restrictedSeatWarning } from "./workspace-restricted-seat-summary-model";
export async function WorkspaceRestrictedSeatSummary({
  orgId,
  locale,
  timezone,
}: {
  orgId: string;
  locale: string;
  timezone: string;
}) {
  if ((await getAccessSummary())?.aal !== "aal2") return null;
  const t = await getTranslations("workspaceRestrictedSeatSummary");
  const result = await (await createClient()).rpc("workspace_restricted_seat_summary", { p_org: orgId });
  if (result.error?.code === "42501") return null;
  const data = result.error ? null : restrictedSeatSummary(result.data);
  const value = (n: number | null) => (n === null ? t("unavailable") : formatNumber(n, locale));
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      {!data ? (
        <ErrorState title={t("loadFailed")} />
      ) : (
        <CardBody className="space-y-4">
          <p className="text-xs text-muted">
            {t(data.runtime_enabled ? "runtimeOn" : "runtimeOff")}{" "}
            {data.expiry ? t("expiry", { date: formatDateTime(data.expiry, locale, timezone) }) : t("noExpiry")}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.pools.map((p) => {
              const warning = restrictedSeatWarning(p, data.runtime_enabled);
              return (
                <section key={p.license} className="rounded-md border border-border p-3">
                  <h3 className="mb-3 font-semibold">{t(p.license)}</h3>
                  <DescriptionList
                    items={[
                      { label: t("approved"), value: value(p.approved) },
                      { label: t("active"), value: value(p.active) },
                      { label: t("reserved"), value: value(p.reserved) },
                      { label: t("available"), value: value(p.available) },
                      { label: t("over"), value: value(p.over_limit) },
                    ]}
                  />
                  {warning ? (
                    <Alert className="mt-3" tone="warning">
                      {warning.state === "over"
                        ? t("overWarning", { count: warning.over })
                        : t(warning.state === "near" ? "nearWarning" : "fullWarning")}
                    </Alert>
                  ) : null}
                  {!p.armed ? <p className="mt-2 text-xs text-muted">{t("notOptedIn")}</p> : null}
                </section>
              );
            })}
          </div>
        </CardBody>
      )}
    </Card>
  );
}
