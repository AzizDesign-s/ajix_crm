import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { operationsStructureCopy } from "@/features/platform/operations-structure-copy";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { canExportGovernance } from "@/features/platform/governance-export";
import { getAccessSummary } from "@/lib/auth/session";
import { governanceCopy } from "@/features/platform/governance-copy";
import { governanceFilter, governanceToday, retentionFilters, retentionState } from "@/features/platform/governance";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, parseListParams, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const path = "/admin/governance";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: governanceCopy((await params).locale).title };
}

export default async function DataGovernancePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform("organizations.read");
  const { locale } = await params;
  const copy = governanceCopy(locale);
  const ui = operationsStructureCopy(locale);
  const sp = await searchParams;
  const lp = parseListParams(sp, { sortable: [], defaultSort: "data_retention_until" });
  const filter = governanceFilter(sp.retention);
  const now = new Date();
  const today = governanceToday(now);
  const soonThrough = governanceToday(now, 30);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const db = await createClient();
  let query = db
    .from("organizations")
    .select("id,name,data_retention_until", { count: "exact" })
    .eq("status", "offboarding")
    .order("data_retention_until", { ascending: true, nullsFirst: false })
    .order("id")
    .range(lp.from, lp.to);
  if (filter === "due") query = query.lte("data_retention_until", today);
  if (filter === "soon") query = query.gt("data_retention_until", today).lte("data_retention_until", soonThrough);
  if (filter === "scheduled") query = query.gt("data_retention_until", soonThrough);
  if (filter === "missing") query = query.is("data_retention_until", null);

  const { data, count, error } = await query;
  const rows = data ?? [];
  const outOfRange = lp.page > 1 && (error?.code === "PGRST103" || (!error && lp.from >= (count ?? 0)));
  const canManage = canPlatform(access, "settings.manage");
  const canExport = canManage && canExportGovernance(await getAccessSummary());
  const canAnalytics = canPlatform(access, "analytics.read");
  const canPackages = canPlatform(access, "packages.manage");
  const link = (patch: Record<string, string | null>) => path + buildQueryString(sp, patch);

  const toolbar = (
    <AdminListToolbar
      searchable={false}
      filters={[
        {
          key: "retention",
          label: copy.state,
          options: retentionFilters.filter((value) => value !== "all").map((value) => ({ value, label: copy[value] })),
        },
      ]}
    />
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={copy.title}
        description={copy.intro}
        actions={
          <Link href="/admin/settings?tab=security" className={buttonClass("outline")}>
            {copy.security}
          </Link>
        }
      />
      <Card>
        <CardHeader title={copy.review} description={copy.reviewNote} />
        <CardBody className="p-0">
          {outOfRange || error || count === null ? (
            <>
              <div className="border-b border-border p-4">{toolbar}</div>
              {outOfRange ? (
                <EmptyState
                  title={copy.noMatches}
                  action={
                    <Link href={link({ page: null })} className={buttonClass("outline")}>
                      {copy.first}
                    </Link>
                  }
                />
              ) : (
                <ErrorState
                  title={copy.error}
                  action={
                    <Link href={link({})} className={buttonClass("outline")}>
                      {copy.retry}
                    </Link>
                  }
                />
              )}
            </>
          ) : (
            <OptimusTable
              id="governance-retention"
              toolbar={toolbar}
              columns={[
                { key: "workspace", label: copy.workspace, required: true, className: "min-w-48" },
                { key: "deadline", label: copy.deadline, className: "whitespace-nowrap" },
                { key: "state", label: copy.state },
              ]}
              labels={{ columns: ui.columns, reset: ui.reset, empty: filter === "all" ? copy.empty : copy.noMatches }}
              footer={
                count > 0 ? <AdminListPagination page={lp.page} pageSize={lp.pageSize} total={count} /> : undefined
              }
              rows={rows.map((row) => {
                const state = retentionState(row.data_retention_until, today, soonThrough);
                return {
                  key: row.id,
                  cells: {
                    workspace: (
                      <Link
                        href={"/admin/organizations/" + row.id}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {row.name}
                      </Link>
                    ),
                    deadline:
                      state === "missing"
                        ? copy.missing
                        : dateFormat.format(new Date(row.data_retention_until + "T00:00:00Z")),
                    state: <Badge>{copy[state]}</Badge>,
                  },
                };
              })}
            />
          )}
        </CardBody>
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={copy.exports} description={copy.exportsNote} />
          <CardBody className="flex flex-wrap items-center gap-2">
            {canAnalytics ? (
              <Link href="/admin/analytics" className={buttonClass("outline")}>
                {copy.analytics}
              </Link>
            ) : null}
            {canPackages ? (
              <Link href="/admin/packages" className={buttonClass("outline")}>
                {copy.packages}
              </Link>
            ) : null}
            {canExport ? (
              <a href="/api/admin/governance.csv" className={buttonClass("outline")}>
                {copy.metadataExport}
              </a>
            ) : null}
            {canManage ? <p className="basis-full text-sm text-muted">{copy.metadataNote}</p> : null}
            {canManage && !canExport ? <p className="basis-full text-sm text-muted">{copy.metadataMfa}</p> : null}
            {!canAnalytics && !canPackages && !canExport ? (
              <p className="text-sm text-muted">{copy.noReports}</p>
            ) : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={copy.recovery} />
          <CardBody className="space-y-2">
            <Badge>{copy.notVerified}</Badge>
            <p className="text-sm text-muted">{copy.recoveryNote}</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
