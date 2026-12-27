import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { restrictedCapacityReviewSnapshot } from "./restricted-capacity-review-model";

export async function RestrictedCapacityReviewStatus({
  organization,
  subscription,
  version,
  locale,
}: {
  organization: string;
  subscription: string;
  version: string;
  locale: string;
}) {
  const access = await getAccessSummary();
  if (access?.aal !== "aal2") return null;
  const t = await getTranslations("restrictedCapacityReview"),
    c = await getTranslations("restrictedCapacity");
  const db = await createClient();
  const payload = { p_org: organization, p_subscription: subscription };
  const review = await db.rpc("read_restricted_capacity_review_status", payload);
  const data = review.error ? null : restrictedCapacityReviewSnapshot(organization, version, review.data);
  const count = (n: number | null) => (n === null ? t("none") : formatNumber(n, locale));
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      {data === null ? (
        <ErrorState title={t("unavailable")} />
      ) : !data.rows.length ? (
        <EmptyState title={c("noTerms")} />
      ) : (
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{t(data.runtimeEnabled ? "reviewOnly" : "notEnabledHere")}</Badge>
            <p className="text-sm text-muted">{t(data.runtimeEnabled ? "runtimeOn" : "runtimeOff")}</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {data.rows.map((row) => (
              <section key={row.license} className="space-y-3 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium">{c(row.license)}</h3>
                  <Badge>{t(row.state)}</Badge>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt>{t("prepared")}</dt>
                  <dd>{count(row.prepared)}</dd>
                  <dt>{t("approved")}</dt>
                  <dd>{count(row.approved)}</dd>
                  {row.approvalAt ? (
                    <>
                      <dt>{t("approvedAt")}</dt>
                      <dd>{formatDateTime(row.approvalAt, locale, "UTC")}</dd>
                    </>
                  ) : null}
                  {row.reviewAt ? (
                    <>
                      <dt>{t("reviewedAt")}</dt>
                      <dd>{formatDateTime(row.reviewAt, locale, "UTC")}</dd>
                    </>
                  ) : null}
                </dl>
              </section>
            ))}
          </div>
        </CardBody>
      )}
    </Card>
  );
}
