import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { first, type SearchParams } from "@/lib/list-params";
import { intakeStatus, intakeStatuses, recentIntakeFilter } from "./intake-history-model";
import { OptimusTable } from "@/components/platform/optimus-table";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

const status = intakeStatus;
const count = z.number().int().nonnegative();
const details = z.object({
  website: z.object({ forms: count, active_forms: count, lifetime_submissions: count }),
  meta: z.object({
    total: count,
    processed: count,
    needs_review: count,
    last_received_at: z.iso.datetime({ offset: true }).nullable(),
  }),
  recent_meta_events: z
    .array(
      z.object({
        status,
        received_at: z.iso.datetime({ offset: true }),
        processed_at: z.iso.datetime({ offset: true }).nullable(),
      }),
    )
    .max(25),
});

export async function LeadIntakeHealth({
  ctx,
  locale,
  params,
}: {
  ctx: WorkspaceContext;
  locale: string;
  params: SearchParams;
}) {
  if (!can(ctx, "marketing.read")) return null;
  const [supabase, t, tc] = await Promise.all([
    createClient(),
    getTranslations("marketingIntake"),
    getTranslations("common"),
  ]);
  const { data, error } = await supabase.rpc("workspace_lead_intake_health", { p_org: ctx.organization.id });
  const result = details.safeParse(data);
  if (error || !result.success) return <ErrorState title={t("unavailable")} body={t("unavailableDetails")} />;
  const { website, meta, recent_meta_events: events } = result.data;
  const filtered = recentIntakeFilter(events, first(params.intakeStatus));
  const number = (n: number) => formatNumber(n, locale);
  const time = (value: string) => formatDateTime(value, locale, ctx.organization.timezone);
  return (
    <section className="space-y-4" aria-label={t("title")}>
      <p className="text-sm text-muted">{t("description")}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("website")} description={t("websiteScope")} />
          <CardBody>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-muted">{t("accepted")}</dt>
                <dd className="tabular text-xl font-semibold">{number(website.lifetime_submissions)}</dd>
              </div>
              <div>
                <dt className="text-muted">{t("forms")}</dt>
                <dd>{t("formsCount", { active: number(website.active_forms), total: number(website.forms) })}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("meta")} description={t("metaScope")} />
          <CardBody className="space-y-3">
            <dl className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <dt className="text-muted">{t("tracked")}</dt>
                <dd className="tabular font-semibold">{number(meta.total)}</dd>
              </div>
              <div>
                <dt className="text-muted">{t("processedCount")}</dt>
                <dd className="tabular font-semibold">{number(meta.processed)}</dd>
              </div>
              <div>
                <dt className="text-muted">{t("reviewCount")}</dt>
                <dd className="tabular font-semibold">{number(meta.needs_review)}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted">
              {meta.last_received_at ? t("lastDelivery", { time: time(meta.last_received_at) }) : t("noDelivery")}
            </p>
          </CardBody>
        </Card>
      </div>
      <OptimusTable
        adjustable
        id="workspace-marketing-intake-v1"
        labels={{ columns: tc("tableColumns"), reset: tc("reset"), empty: t("recentEmpty") }}
        toolbar={
          <div className="space-y-2 px-4 py-2">
            <p className="text-sm font-medium">{t("recentTitle")}</p>
            <p className="text-xs text-muted">{t("recentFilterScope")}</p>
            <AdminListToolbar
              searchable={false}
              filters={[
                {
                  key: "intakeStatus",
                  label: tc("status"),
                  options: intakeStatuses.map((value) => ({ value, label: t("status_" + value) })),
                },
              ]}
              resultCount={filtered.length}
            />
          </div>
        }
        columns={[
          { key: "received", label: t("receivedAt"), required: true },
          { key: "status", label: tc("status") },
          { key: "processed", label: t("updatedAt") },
          { key: "diagnostic", label: t("guidance") },
        ]}
        rows={filtered.map((event, i) => ({
          key: `${event.received_at}:${i}`,
          cells: {
            received: <time dateTime={event.received_at}>{time(event.received_at)}</time>,
            status: (
              <StatusBadge
                status={event.status === "processed" ? "succeeded" : event.status}
                label={t(`status_${event.status}`)}
              />
            ),
            processed: event.processed_at ? <time dateTime={event.processed_at}>{time(event.processed_at)}</time> : "-",
            diagnostic: (
              <span className="block max-w-sm break-words whitespace-normal">{t(`guidance_${event.status}`)}</span>
            ),
          },
        }))}
      />
    </section>
  );
}
