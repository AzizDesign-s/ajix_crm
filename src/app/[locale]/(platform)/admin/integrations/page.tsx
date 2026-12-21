import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { OptimusTable } from "@/components/platform/optimus-table";
import { OperationsInspectionSheet } from "@/features/platform/operations-inspection-sheet";
import { operationsStructureCopy } from "@/features/platform/operations-structure-copy";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { LinkTabs } from "@/components/ui/page-header";
import { integrations } from "@/config/server-env";
import { OptimusCommercialHeader, OptimusListMetrics } from "@/features/platform/optimus-commercial-ui";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { integrationCopy } from "@/features/platform/integration-copy";
import { IntegrationHealth, integrationHealthCopy } from "@/features/platform/integration-health";
import { IntegrationRetry } from "@/features/platform/integration-retry";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, first, parseListParams, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";

const path = "/admin/integrations";
const jobStates = ["queued", "running", "succeeded", "failed", "dead"] as const;
const webhookStates = ["received", "processed", "failed", "ignored", "duplicate", "rejected"] as const;
type Job = {
  id: string;
  type: string;
  status: (typeof jobStates)[number];
  attempts: number;
  max_attempts: number;
  run_at: string;
  created_at: string;
  completed_at: string | null;
};
type Hook = {
  id: string;
  provider: string;
  event_id: string;
  status: (typeof webhookStates)[number];
  signature_valid: boolean;
  organization_name: string | null;
  received_at: string;
  processed_at: string | null;
  attempts: number;
};

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("integrations") };
}

export default async function IntegrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("integrations.read");
  const t = await getTranslations("admin"),
    tn = await getTranslations("nav"),
    tc = await getTranslations("common");
  const c = integrationCopy(locale),
    ui = commercialCopy(locale);
  const structure = operationsStructureCopy(locale);
  const raw = await searchParams;
  const selectedTab = first(raw.tab);
  const tab = selectedTab === "health" || selectedTab === "jobs" ? selectedTab : "webhooks";
  const states = tab === "jobs" ? jobStates : webhookStates;
  const lp = parseListParams(raw, { sortable: [], defaultSort: "", filters: ["status"] });
  const status = states.find((s) => s === lp.filters.status);
  const db = await createClient();
  const { data, error } =
    tab === "health"
      ? { data: null, error: null }
      : await db.rpc("platform_integration_monitor", {
          p_kind: tab,
          p_status: status ?? null,
          p_query: lp.q,
          p_offset: lp.from,
          p_limit: lp.pageSize,
        });
  const result = data as { total: number; rows: (Job | Hook)[] } | null;
  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const href = tab === "jobs" ? path + "?tab=jobs" : path;
  const filtered = Boolean(lp.q || status);
  if (!error && total > 0 && !rows.length && lp.page > 1)
    redirect("/" + locale + path + buildQueryString(raw, { page: 1 }));
  const settings = [
    [c.supabase, integrations.serviceRole],
    [c.resend, integrations.email],
    [c.meta, integrations.meta],
    [c.encryption, integrations.encryption],
    [c.cron, integrations.cron],
  ] as const;
  const manage = canPlatform(access, "integrations.manage");
  const date = (value: string | null) => (value ? formatDateTime(value, locale) : "—");

  const filters = (
    <AdminListToolbar
      searchPlaceholder={tab === "jobs" ? c.searchJobs : c.searchEvents}
      resultCount={error ? undefined : total}
      filters={[
        { key: "status", label: tc("status"), options: states.map((value) => ({ value, label: c.statuses[value] })) },
      ]}
    />
  );
  const configured = settings.filter(([, ready]) => ready).length;
  const setup = (
    <Card>
      <CardHeader
        title={t("integrationStatus")}
        description={c.configuredNotHealthy}
        className="flex-wrap gap-3 px-4 py-4 sm:px-6 sm:py-5"
      />
      <CardBody className="px-4 py-4 sm:px-6 sm:py-5">
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {settings.map(([label, ready]) => (
            <li
              key={label}
              className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/35 px-4 py-3.5 text-sm"
            >
              <span className="min-w-0 font-medium break-words">{label}</span>
              <StatusBadge
                status={ready ? "active" : "not_configured"}
                label={ready ? tc("configured") : tc("notConfigured")}
              />
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
  return (
    <div className="grid min-w-0 gap-y-5 sm:gap-y-6">
      <div className="-mb-5">
        <OptimusCommercialHeader list area="integrations" title={tn("integrations")} description={c.intro} />
      </div>
      <div className="[&_dl]:mb-0">
        <OptimusListMetrics
          locale={locale}
          percentageBase={settings.length}
          items={[
            {
              label: locale === "ar" ? "الخدمات المهيأة" : "Configured services",
              value: configured,
              caption: locale === "ar" ? "الإعداد لا يؤكد الاتصال" : "Configuration does not verify connectivity",
            },
            {
              label: locale === "ar" ? "الخدمات غير المهيأة" : "Not configured",
              value: settings.length - configured,
            },
            ...(tab !== "health" && !error
              ? [
                  {
                    label: locale === "ar" ? "النتائج المطابقة" : "Matching records",
                    value: total,
                    skipShare: true,
                  },
                ]
              : []),
          ]}
        />
      </div>
      <LinkTabs
        active={tab}
        className="mb-0 gap-2"
        itemClassName="min-h-11 px-4 py-2.5"
        tabs={[
          { key: "webhooks", label: t("webhooks"), href: path },
          { key: "jobs", label: t("jobs"), href: path + "?tab=jobs" },
          { key: "health", label: integrationHealthCopy(locale).title, href: path + "?tab=health" },
        ]}
      />
      {tab === "health" ? (
        <div className="grid min-w-0 gap-5 sm:gap-6">
          <IntegrationHealth locale={locale} />
          {setup}
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 sm:gap-5">
          {error ? (
            <>
              {filters}
              <Card>
                <ErrorState
                  title={ui.loadFailed}
                  body={ui.loadHelp}
                  action={
                    <a href={"/" + locale + href} className={buttonClass("outline")}>
                      {ui.retry}
                    </a>
                  }
                />
              </Card>
            </>
          ) : (
            <>
              <p className="max-w-3xl text-xs leading-relaxed text-muted">{c.hiddenDetails}</p>
              <OptimusTable
                key={tab}
                id={"integrations-" + tab}
                toolbar={filters}
                footer={
                  total > 0 ? <AdminListPagination page={lp.page} pageSize={lp.pageSize} total={total} /> : undefined
                }
                columns={
                  tab === "jobs"
                    ? [
                        { key: "title", label: structure.job, required: true, className: "min-w-48" },
                        { key: "status", label: tc("status") },
                        { key: "attempts", label: c.attempts },
                        { key: "date", label: c.created, className: "whitespace-nowrap" },
                        { key: "nextRun", label: c.nextRun, className: "whitespace-nowrap" },
                        { key: "actions", label: structure.actions, required: true },
                      ]
                    : [
                        { key: "title", label: structure.event, required: true, className: "min-w-48" },
                        { key: "status", label: tc("status") },
                        { key: "signature", label: structure.signature },
                        { key: "organization", label: structure.organization },
                        { key: "date", label: c.received, className: "whitespace-nowrap" },
                        { key: "actions", label: structure.actions, required: true },
                      ]
                }
                labels={{
                  columns: structure.columns,
                  reset: structure.reset,
                  empty: filtered ? ui.noMatches : tab === "jobs" ? c.noJobs : c.noEvents,
                }}
                rows={rows.map((row) => {
                  if ("type" in row) {
                    const title = row.type === "email.send" ? c.emailSend : row.type;
                    const retryable = row.status === "failed" || row.status === "dead";
                    const attempts = formatNumber(row.attempts, locale) + "/" + formatNumber(row.max_attempts, locale);
                    const nextRun = row.status === "queued" || row.status === "failed" ? date(row.run_at) : null;
                    return {
                      key: row.id,
                      cells: {
                        title: <span className="font-semibold break-words">{title}</span>,
                        status: <StatusBadge status={row.status} label={c.statuses[row.status]} />,
                        attempts,
                        date: date(row.created_at),
                        nextRun: nextRun ?? "—",
                        actions: (
                          <div className="flex flex-wrap items-center gap-2">
                            <OperationsInspectionSheet label={structure.details} title={title}>
                              <dl className="space-y-4 text-sm">
                                {[
                                  [c.reference, row.id],
                                  [tc("status"), c.statuses[row.status]],
                                  [c.attempts, attempts],
                                  [c.created, date(row.created_at)],
                                  [c.nextRun, nextRun],
                                  [c.processedAt, row.completed_at ? date(row.completed_at) : null],
                                ]
                                  .filter(([, value]) => value !== null)
                                  .map(([label, value]) => (
                                    <div key={label}>
                                      <dt className="text-muted">{label}</dt>
                                      <dd className="mt-1 break-all">
                                        <bdi>{value}</bdi>
                                      </dd>
                                    </div>
                                  ))}
                              </dl>
                            </OperationsInspectionSheet>
                            {retryable && manage ? <IntegrationRetry id={row.id} name={title} /> : null}
                          </div>
                        ),
                      },
                    };
                  }
                  const signature = row.signature_valid ? c.verified : c.invalid;
                  return {
                    key: row.id,
                    cells: {
                      title: (
                        <>
                          <p className="font-semibold">{row.provider}</p>
                          <p className="max-w-xs truncate text-xs text-muted">
                            <bdi>{row.event_id}</bdi>
                          </p>
                        </>
                      ),
                      status: <StatusBadge status={row.status} label={c.statuses[row.status]} />,
                      signature: <Badge tone={row.signature_valid ? "green" : "red"}>{signature}</Badge>,
                      organization: row.organization_name ?? "—",
                      date: date(row.received_at),
                      actions: (
                        <OperationsInspectionSheet label={structure.details} title={row.provider}>
                          <dl className="space-y-4 text-sm">
                            {[
                              [c.reference, row.event_id],
                              [tc("status"), c.statuses[row.status]],
                              [c.signature, signature],
                              [structure.organization, row.organization_name],
                              [c.received, date(row.received_at)],
                              [c.processedAt, row.processed_at ? date(row.processed_at) : null],
                              [c.attempts, formatNumber(row.attempts, locale)],
                            ]
                              .filter(([, value]) => value !== null)
                              .map(([label, value]) => (
                                <div key={label}>
                                  <dt className="text-muted">{label}</dt>
                                  <dd className="mt-1 break-all">
                                    <bdi>{value}</bdi>
                                  </dd>
                                </div>
                              ))}
                          </dl>
                        </OperationsInspectionSheet>
                      ),
                    },
                  };
                })}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
