import { campaignQualificationRate } from "./campaign-quality-model";
import { campaignMetadataRevision, canEditCampaignMetadata } from "./campaign-metadata-model";
import { CampaignMetadataControls } from "./campaign-metadata-controls";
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
import { ArrowRightLeft, BadgeCheck, Megaphone, Users } from "lucide-react";
import { BarChartView } from "@/components/charts";
import { ChartCard, StatCard } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { RouteSheet } from "@/components/ui/route-sheet";
import { CampaignRowMenu, type CampaignPanel } from "./campaign-row-menu";
import { buildQueryString, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { getCampaigns } from "@/features/crm/lookups";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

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
  const day = (value: string | null) => (value ? formatDate(value, locale) : t("dateUnset"));
  const number = (n: number | null) =>
    n === null ? <span className="text-muted">{t("restricted")}</span> : formatNumber(n, locale);
  const panels = { manage: null, statusEdit: null, dateEdit: null, spend: null, metadataEdit: null, new: null };
  const address = (panel?: CampaignPanel, id?: string) =>
    "/app/marketing" + buildQueryString(params, { tab: "campaigns", ...panels, ...(panel ? { [panel]: id } : {}) });
  const rowPanels = (row: (typeof rows)[number]) => {
    if (!writable) return [];
    const open: { panel: CampaignPanel; label: string }[] = [{ panel: "manage", label: lifecycle("title") }];
    if (canEditMetadata && editable(row.id) && metadataRows.success && metadataRows.data.some((m) => m.id === row.id))
      open.push({ panel: "metadataEdit", label: metadata("title") });
    if (editable(row.id)) open.push({ panel: "statusEdit", label: t("changeStatus") });
    if (editable(row.id) && dates.has(row.id)) open.push({ panel: "dateEdit", label: t("editDates") });
    if (spend.has(row.id)) open.push({ panel: "spend", label: spendCopy.edit });
    return open.map((item) => ({ ...item, href: address(item.panel, row.id) }));
  };
  // Totals only when every campaign is on this page and every count may be seen.
  const complete = counts_available && rows.length > 0 && rows.length === total;
  const totals = (["visible_leads", "qualified_leads", "converted_leads"] as const).flatMap((key) =>
    complete && rows.every((row) => row[key] !== null)
      ? [
          {
            key,
            total: rows.reduce((sum, row) => sum + row[key]!, 0),
            points: rows
              .map((row) => ({ label: row.name, value: row[key]! }))
              .filter((point) => point.value > 0)
              .sort((x, y) => y.value - x.value)
              .slice(0, 10),
          },
        ]
      : [],
  );
  const look = {
    visible_leads: { label: t("leads"), color: "people", icon: <Users /> },
    qualified_leads: { label: t("qualified"), color: "progress", icon: <BadgeCheck /> },
    converted_leads: { label: t("converted"), color: "documents", icon: <ArrowRightLeft /> },
  } as const;
  const charted = [...rows]
    .filter((row) => (row.visible_leads ?? 0) > 0)
    .sort((x, y) => y.visible_leads! - x.visible_leads!)
    .slice(0, 8);
  return (
    <section className="min-w-0 space-y-4" aria-label={t("title")}>
      {!counts_available ? (
        <p role="status" className="text-sm text-muted">
          {t("noLeadAccess")}
        </p>
      ) : null}
      {totals.length ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={t("activeCampaigns")}
            value={formatNumber(rows.filter((row) => row.status === "active" && !archived.has(row.id)).length, locale)}
            hint={t("campaignTotal", { total })}
            icon={<Megaphone />}
            color="money"
          />
          {totals.map((item) => (
            <StatCard
              key={item.key}
              label={look[item.key].label}
              value={formatNumber(item.total, locale)}
              icon={look[item.key].icon}
              color={look[item.key].color}
              detail={{
                name: look[item.key].label,
                explanation: t("byCampaign"),
                measure: t("leads"),
                shape: "parts",
                points: item.points,
              }}
            />
          ))}
        </div>
      ) : null}
      {counts_available && charted.length ? (
        <ChartCard title={t("chartTitle")} description={t("chartHint")}>
          <BarChartView
            horizontal
            wholeNumbers
            xKey="name"
            color={1}
            bars={[
              { key: "leads", label: t("leads") },
              { key: "qualified", label: t("qualified") },
              { key: "converted", label: t("converted") },
            ]}
            data={charted.map((row) => ({
              name: row.name,
              leads: row.visible_leads ?? 0,
              qualified: row.qualified_leads ?? 0,
              converted: row.converted_leads ?? 0,
            }))}
            height={Math.max(200, charted.length * 62 + 60)}
          />
        </ChartCard>
      ) : null}
      {managed && writable ? (
        <RouteSheet title={panelTitle(lifecycle("title"), managed.name)} closeHref={address()}>
          <CampaignLifecycle key={managed.id} ctx={ctx} locale={locale} id={managed.id} />
        </RouteSheet>
      ) : null}
      {selectedCampaign && selectedSpend && writable ? (
        <RouteSheet
          title={panelTitle(spendCopy.edit, selectedCampaign.name)}
          description={spendCopy.description}
          closeHref={address()}
        >
          <CampaignSpendControls
            key={selectedSpend.id}
            row={selectedSpend}
            locale={locale}
            defaultCurrency={ctx.organization.currency}
          />
        </RouteSheet>
      ) : null}
      {statusCampaign && editable(statusCampaign.id) ? (
        <RouteSheet
          title={panelTitle(t("changeStatus"), statusCampaign.name)}
          description={t("statusDescription")}
          closeHref={address()}
        >
          <CampaignStatusControls key={statusCampaign.id} id={statusCampaign.id} current={statusCampaign.status} />
        </RouteSheet>
      ) : null}
      {dateCampaign && selectedDates && editable(dateCampaign.id) ? (
        <RouteSheet
          title={panelTitle(t("editDates"), dateCampaign.name)}
          description={t("datesDescription")}
          closeHref={address()}
        >
          <CampaignScheduleControls key={dateCampaign.id} id={dateCampaign.id} current={selectedDates} />
        </RouteSheet>
      ) : null}
      {metadataCampaign && selectedMetadata && canEditMetadata && editable(metadataCampaign.id) ? (
        <RouteSheet
          title={panelTitle(metadata("title"), metadataCampaign.name)}
          description={metadata("description")}
          closeHref={address()}
        >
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
        </RouteSheet>
      ) : null}
      <OptimusTable
        adjustable
        id="workspace-campaign-performance"
        columns={[
          { key: "name", label: tc("name"), required: true },
          { key: "channel", label: marketing("channel") },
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
          { key: "utm", label: t("utm") },
          ...(writable ? [{ key: "actions", label: tc("actions"), required: true, menu: true }] : []),
        ]}
        labels={{ columns: tc("tableColumns"), reset: tc("reset"), empty: tc("noData") }}
        emptyState={<EmptyState title={t("none")} body={t("noneBody")} />}
        rows={rows.map((row) => {
          const value = spend.get(row.id);
          const rate = campaignQualificationRate(row.visible_leads, row.qualified_leads);
          return {
            key: row.id,
            cells: {
              name: (
                <span className="flex max-w-56 min-w-40 flex-wrap items-center gap-1.5 whitespace-normal">
                  <bdi className="font-medium break-words">{row.name}</bdi>
                  {archived.has(row.id) ? <Badge>{lifecycle("archived")}</Badge> : null}
                </span>
              ),
              channel: t(`channels.${row.channel}`),
              utm: <bdi className="block max-w-44 break-words whitespace-normal">{row.utm_campaign ?? "-"}</bdi>,
              status: <StatusBadge status={row.status} label={t(`statuses.${row.status}`)} />,
              dates: dates.has(row.id) ? (
                <span className="block text-sm whitespace-nowrap">
                  <bdi>{day(dates.get(row.id)!.starts_on)}</bdi> – <bdi>{day(dates.get(row.id)!.ends_on)}</bdi>
                </span>
              ) : (
                <span className="text-muted">{t("datesUnavailable")}</span>
              ),
              leads: number(row.visible_leads),
              qualified: number(row.qualified_leads),
              qualificationRate:
                rate.status === "value" ? (
                  <span className="flex min-w-24 items-center gap-2 tabular-nums">
                    <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-sunken">
                      <span
                        className="block h-full rounded-full bg-success"
                        style={{ width: Math.min(1, rate.fraction) * 100 + "%" }}
                      />
                    </span>
                    {percent.format(rate.fraction)}
                  </span>
                ) : (
                  <span className="block min-w-28 text-muted">{quality(rate.status)}</span>
                ),
              converted: number(row.converted_leads),
              actual_spend:
                value?.amount && value.currency ? (
                  formatCurrency(value.amount, value.currency, locale)
                ) : (
                  <span className="text-muted">{value ? spendCopy.notSet : spendCopy.unavailable}</span>
                ),
              cost_per_lead:
                value?.cost_per_lead && value.currency
                  ? formatCurrency(value.cost_per_lead, value.currency, locale)
                  : "-",
              budget:
                row.planned_budget !== null && row.budget_currency
                  ? formatCurrency(row.planned_budget, row.budget_currency, locale)
                  : "-",
              actions: <CampaignRowMenu label={tc("actions") + ": " + row.name} items={rowPanels(row)} />,
            },
          };
        })}
        footer={total > 0 ? <AdminListPagination total={total} page={paging.page} pageSize={pageSize} /> : undefined}
      />
      <Disclosure label={t("how")}>
        <ul className="max-w-3xl list-disc space-y-1.5 ps-8 text-sm text-muted">
          <li>{t("description")}</li>
          {counts_available ? <li>{quality("description")}</li> : null}
          {budget_visible ? <li>{spendCopy.hint}</li> : null}
        </ul>
      </Disclosure>
    </section>
  );
}

const panelTitle = (action: string, name: string) => (
  <>
    {action}: <bdi>{name}</bdi>
  </>
);
