import { campaignQualificationRate } from "./campaign-quality-model";
import { campaignMetadataRevision, canEditCampaignMetadata } from "./campaign-metadata-model";
import { CampaignMetadataControls } from "./campaign-metadata-controls";
import { attributionCopy } from "./workspace-utm-attribution-model";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { CampaignSpendControls } from "./campaign-spend-controls";
import { CampaignLifecycle } from "./campaign-lifecycle";
import { CampaignStatusControls } from "./campaign-status-controls";
import { CampaignScheduleControls } from "./campaign-schedule-controls";
import { campaignScheduleRows } from "./campaign-schedule-model";
import { campaignStatus } from "./campaign-status-model";
import { campaignSpendCopy, campaignSpendRows } from "./campaign-spend-model";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { AdminListPagination } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ErrorState } from "@/components/ui/feedback";
import { buildQueryString, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { getCampaigns } from "@/features/crm/lookups";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatNumber } from "@/lib/utils";

const count = z.number().int().nonnegative().nullable();
const campaign = z.object({
  id: z.uuid(),
  name: z.string(),
  channel: z.enum(["meta", "google", "email", "website", "event", "referral", "other"]),
  status: campaignStatus,
  utm_campaign: z.string().nullable(),
  planned_budget: z.number().nonnegative().nullable(),
  budget_currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  visible_leads: count,
  qualified_leads: count,
  converted_leads: count,
});
const response = z.object({
  total: z.number().int().nonnegative(),
  counts_available: z.boolean(),
  budget_visible: z.boolean(),
  rows: z.array(campaign).max(100),
});

export async function CampaignPerformance({
  ctx,
  locale,
  params,
}: {
  ctx: WorkspaceContext;
  locale: string;
  params: SearchParams;
}) {
  if (!can(ctx, "marketing.read")) return null;
  const [t, tc, marketing, supabase] = await Promise.all([
    getTranslations("campaignPerformance"),
    getTranslations("common"),
    getTranslations("marketing"),
    createClient(),
  ]);
  const paging = parseListParams(params, { sortable: ["created_at"], defaultSort: "created_at" });
  const pageSize = paging.pageSize;
  const { data, error } = await supabase.rpc("workspace_campaign_performance", {
    p_org: ctx.organization.id,
    p_offset: (paging.page - 1) * pageSize,
    p_limit: pageSize,
  });
  const parsed = response.safeParse(data);
  if (error || !parsed.success) return <ErrorState title={t("unavailable")} />;
  const { rows, total, budget_visible, counts_available } = parsed.data;
  const spendCopy = campaignSpendCopy(locale);
  const spendResult =
    budget_visible && rows.length
      ? await supabase.rpc("workspace_campaign_spend_summary", {
          p_org: ctx.organization.id,
          p_ids: rows.map((r) => r.id),
        })
      : null;
  const spendParsed = campaignSpendRows.safeParse(spendResult?.data ?? []);
  const spend = new Map(!spendResult?.error && spendParsed.success ? spendParsed.data.map((r) => [r.id, r]) : []);
  const selectedCampaign = rows.find((r) => r.id === first(params.spend));
  const selectedSpend = selectedCampaign ? spend.get(selectedCampaign.id) : undefined;
  const writable = canWrite(ctx, "marketing.manage");
  const lifecycle = await getTranslations("campaignLifecycle");
  const archived = new Set((await getCampaigns(ctx.organization.id)).filter((c) => c.archived).map((c) => c.id));
  const editable = (id: string) => writable && !archived.has(id);
  const managed = rows.find((row) => row.id === first(params.manage));
  const statusCampaign = rows.find((row) => row.id === first(params.statusEdit));
  const dateCampaign = rows.find((row) => row.id === first(params.dateEdit));
  const datesResult = rows.length
    ? await supabase
        .from("campaigns")
        .select("id, starts_on, ends_on, updated_at")
        .eq("organization_id", ctx.organization.id)
        .in(
          "id",
          rows.map((row) => row.id),
        )
    : null;
  const datesParsed = campaignScheduleRows.safeParse(
    (datesResult?.data ?? []).map(({ id, starts_on, ends_on }) => ({ id, starts_on, ends_on })),
  );
  const dates = new Map(!datesResult?.error && datesParsed.success ? datesParsed.data.map((row) => [row.id, row]) : []);
  const selectedDates = dateCampaign ? dates.get(dateCampaign.id) : undefined;
  const metadataRows = z
    .array(campaignMetadataRevision)
    .max(100)
    .safeParse(datesResult?.data ?? []);
  const metadataCampaign = rows.find((row) => row.id === first(params.metadataEdit));
  const selectedMetadata =
    metadataCampaign && metadataRows.success
      ? metadataRows.data.find((row) => row.id === metadataCampaign.id)
      : undefined;
  const canEditMetadata = budget_visible && canEditCampaignMetadata(ctx);
  const metadata = await getTranslations("workspaceCampaignMetadata");
  const quality = await getTranslations("workspaceCampaignQuality");
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const number = (n: number | null) =>
    n === null ? <span className="text-muted">{t("restricted")}</span> : formatNumber(n, locale);
  return (
    <section className="min-w-0 space-y-3" aria-label={t("title")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm text-muted">{t("description")}</p>
        {can(ctx, "leads.read") ? (
          <Link href="/app/marketing/utm" className={buttonClass("outline", "sm")}>
            {attributionCopy(locale).title}
          </Link>
        ) : null}
      </div>
      {!counts_available ? (
        <p role="status" className="text-sm text-muted">
          {t("noLeadAccess")}
        </p>
      ) : null}
      {budget_visible ? <p className="text-sm text-muted">{spendCopy.hint}</p> : null}
      {counts_available && <p className="text-xs text-muted">{quality("description")}</p>}
      {managed ? (
        <CampaignLifecycle key={managed.id} ctx={ctx} locale={locale} id={managed.id} name={managed.name} />
      ) : null}
      {selectedCampaign && selectedSpend && writable ? (
        <CampaignSpendControls
          key={selectedSpend.id}
          row={selectedSpend}
          label={selectedCampaign.name}
          locale={locale}
          defaultCurrency={ctx.organization.currency}
        />
      ) : null}
      {statusCampaign && editable(statusCampaign.id) ? (
        <CampaignStatusControls
          key={statusCampaign.id}
          id={statusCampaign.id}
          name={statusCampaign.name}
          current={statusCampaign.status}
        />
      ) : null}
      {dateCampaign && selectedDates && editable(dateCampaign.id) ? (
        <CampaignScheduleControls
          key={dateCampaign.id}
          id={dateCampaign.id}
          name={dateCampaign.name}
          current={selectedDates}
        />
      ) : null}
      {metadataCampaign && selectedMetadata && canEditMetadata && editable(metadataCampaign.id) && (
        <CampaignMetadataControls
          key={metadataCampaign.id + ":" + selectedMetadata.updated_at}
          id={metadataCampaign.id}
          revision={selectedMetadata.updated_at}
          name={metadataCampaign.name}
          channel={metadataCampaign.channel}
          utm={metadataCampaign.utm_campaign}
          budget={metadataCampaign.planned_budget}
          currency={metadataCampaign.budget_currency ?? ctx.organization.currency}
        />
      )}
      <OptimusTable
        adjustable
        id="workspace-campaign-performance"
        columns={[
          { key: "name", label: tc("name"), required: true },
          { key: "channel", label: marketing("channel") },
          { key: "utm", label: t("utm") },
          { key: "status", label: tc("status") },
          { key: "dates", label: t("campaignDates") },
          ...(counts_available
            ? [
                { key: "leads", label: t("leads") },
                { key: "qualified", label: t("qualified") },
                { key: "qualificationRate", label: quality("title") },
                { key: "converted", label: t("converted") },
              ]
            : []),
          ...(budget_visible
            ? [
                { key: "budget", label: t("plannedBudget") },
                { key: "actual_spend", label: spendCopy.actual },
                { key: "cost_per_lead", label: spendCopy.cost },
              ]
            : []),
        ]}
        labels={{ columns: tc("tableColumns"), reset: tc("reset"), empty: tc("noData") }}
        rows={rows.map((row) => {
          const value = spend.get(row.id);
          const rate = campaignQualificationRate(row.visible_leads, row.qualified_leads);
          return {
            key: row.id,
            cells: {
              name: (
                <div className="space-y-1">
                  <bdi className="block max-w-56 break-words whitespace-normal">{row.name}</bdi>
                  {archived.has(row.id) ? <Badge>{lifecycle("archived")}</Badge> : null}
                  {writable ? (
                    <Link
                      href={
                        "/app/marketing" +
                        buildQueryString(params, {
                          tab: "campaigns",
                          manage: row.id,
                          statusEdit: null,
                          dateEdit: null,
                          spend: null,
                          metadataEdit: null,
                        })
                      }
                      aria-label={lifecycle("title") + ": " + row.name}
                      className={buttonClass("outline", "sm")}
                    >
                      {lifecycle("title")}
                    </Link>
                  ) : null}
                  {canEditMetadata &&
                    editable(row.id) &&
                    metadataRows.success &&
                    metadataRows.data.some((m) => m.id === row.id) && (
                      <Link
                        href={
                          "/app/marketing" +
                          buildQueryString(params, {
                            tab: "campaigns",
                            manage: null,
                            metadataEdit: row.id,
                            statusEdit: null,
                            dateEdit: null,
                            spend: null,
                          })
                        }
                        aria-label={metadata("title") + ": " + row.name}
                        className={buttonClass("outline", "sm")}
                      >
                        {metadata("title")}
                      </Link>
                    )}
                </div>
              ),
              channel: t(`channels.${row.channel}`),
              utm: <bdi className="block max-w-44 break-words whitespace-normal">{row.utm_campaign ?? "-"}</bdi>,
              status: (
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={row.status} label={t(`statuses.${row.status}`)} />
                  {editable(row.id) ? (
                    <Link
                      href={
                        "/app/marketing" +
                        buildQueryString(params, {
                          tab: "campaigns",
                          manage: null,
                          statusEdit: row.id,
                          spend: null,
                          dateEdit: null,
                          metadataEdit: null,
                        })
                      }
                      aria-label={t("changeStatus") + ": " + row.name}
                      className={buttonClass("outline", "sm")}
                    >
                      {t("changeStatus")}
                    </Link>
                  ) : null}
                </div>
              ),
              dates: (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {dates.has(row.id) ? (
                    <span className="text-sm">
                      <bdi>{dates.get(row.id)?.starts_on ?? t("dateUnset")}</bdi> –{" "}
                      <bdi>{dates.get(row.id)?.ends_on ?? t("dateUnset")}</bdi>
                    </span>
                  ) : (
                    <span className="text-muted">{t("datesUnavailable")}</span>
                  )}
                  {editable(row.id) && dates.has(row.id) ? (
                    <Link
                      href={
                        "/app/marketing" +
                        buildQueryString(params, {
                          tab: "campaigns",
                          manage: null,
                          dateEdit: row.id,
                          statusEdit: null,
                          spend: null,
                          metadataEdit: null,
                        })
                      }
                      aria-label={t("editDates") + ": " + row.name}
                      className={buttonClass("outline", "sm")}
                    >
                      {t("editDates")}
                    </Link>
                  ) : null}
                </div>
              ),
              leads: number(row.visible_leads),
              qualified: number(row.qualified_leads),
              qualificationRate:
                rate.status === "value" ? (
                  <span className="tabular-nums">{percent.format(rate.fraction)}</span>
                ) : (
                  <span className="text-muted">{quality(rate.status)}</span>
                ),
              converted: number(row.converted_leads),
              actual_spend: (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {value?.amount && value.currency
                    ? formatCurrency(value.amount, value.currency, locale)
                    : value
                      ? spendCopy.notSet
                      : spendCopy.unavailable}
                  {value && writable ? (
                    <Link
                      href={
                        "/app/marketing" +
                        buildQueryString(params, {
                          tab: "campaigns",
                          manage: null,
                          spend: row.id,
                          statusEdit: null,
                          dateEdit: null,
                          metadataEdit: null,
                        })
                      }
                      aria-label={spendCopy.edit + ": " + row.name}
                      className={buttonClass("outline", "sm")}
                    >
                      {spendCopy.edit}
                    </Link>
                  ) : null}
                </div>
              ),
              cost_per_lead:
                value?.cost_per_lead && value.currency
                  ? formatCurrency(value.cost_per_lead, value.currency, locale)
                  : "-",
              budget:
                row.planned_budget !== null && row.budget_currency
                  ? formatCurrency(row.planned_budget, row.budget_currency, locale)
                  : "-",
            },
          };
        })}
        footer={total > 0 ? <AdminListPagination total={total} page={paging.page} pageSize={pageSize} /> : undefined}
      />
    </section>
  );
}
