import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { first, type SearchParams } from "@/lib/list-params";
import { intakeStatus, intakeStatuses, recentIntakeFilter } from "./intake-history-model";
import { OptimusTable } from "@/components/platform/optimus-table";
import { StatusBadge } from "@/components/ui/badge";
import { CircleCheck, Inbox, Radio, TriangleAlert } from "lucide-react";
import { Disclosure } from "@/components/ui/disclosure";
import { StatCard } from "@/components/ui/card";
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
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={t("website") + " · " + t("accepted")}
          value={number(website.lifetime_submissions)}
          hint={
            t("forms") + ": " + t("formsCount", { active: number(website.active_forms), total: number(website.forms) })
          }
          icon={<Inbox />}
          color="people"
        />
        <StatCard
          label={t("meta") + " · " + t("tracked")}
          value={number(meta.total)}
          hint={t("last30")}
          icon={<Radio />}
          color="documents"
        />
        <StatCard
          label={t("meta") + " · " + t("processedCount")}
          value={number(meta.processed)}
          hint={t("last30")}
          icon={<CircleCheck />}
          color="progress"
        />
        <StatCard
          label={t("meta") + " · " + t("reviewCount")}
          value={number(meta.needs_review)}
          hint={t("last30")}
          icon={<TriangleAlert />}
          color="time"
          tone={meta.needs_review > 0 ? "danger" : "default"}
        />
      </div>
      <p className="text-sm text-muted">
        {meta.last_received_at ? t("lastDelivery", { time: time(meta.last_received_at) }) : t("noDelivery")}
      </p>
      <OptimusTable
        adjustable
        id="workspace-marketing-intake-v1"
        labels={{ columns: tc("tableColumns"), reset: tc("reset"), empty: t("recentEmpty") }}
        toolbar={
          <div className="space-y-2 px-1 pt-1">
            <h2 className="text-base font-semibold">{t("recentTitle")}</h2>
            <p className="text-13 text-muted">{t("recentFilterScope")}</p>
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
      <Disclosure label={t("how")}>
        <ul className="max-w-3xl list-disc space-y-1.5 ps-8 text-sm text-muted">
          <li>{t("description")}</li>
          <li>{t("websiteScope")}</li>
          <li>{t("metaScope")}</li>
        </ul>
      </Disclosure>
    </section>
  );
}
