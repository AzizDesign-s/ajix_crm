import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { dashboardPreviewCopy } from "@/features/platform/dashboard-preview-release-copy";
import { DashboardPreviewReleaseForm } from "@/features/platform/dashboard-preview-release-form";
import { releaseState } from "@/features/platform/dashboard-preview-release-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: dashboardPreviewCopy((await params).locale).title };
}
export default async function ReleaseManagement({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requirePlatform("settings.manage");
  const c = dashboardPreviewCopy(locale);
  const [result, access] = await Promise.all([
    (await createClient()).rpc("read_dashboard_preview_release"),
    getAccessSummary(),
  ]);
  const parsed = releaseState.safeParse(result.data);
  const policy = !result.error && parsed.success ? parsed.data : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title={c.title}
        description={c.intro}
        actions={
          <Link href="/admin/settings" className={buttonClass("outline")}>
            {c.settings}
          </Link>
        }
      />
      {!policy ? (
        <Card>
          <ErrorState title={c.load} />
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader
              title={c.notice}
              actions={<Badge tone={policy.mode === "off" ? "slate" : "blue"}>{c.modes[policy.mode]}</Badge>}
            />
            <CardBody className="space-y-4">
              <dl className="grid gap-4 rounded-lg bg-surface-muted p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">{c.active}</dt>
                  <dd>
                    {c.modes[policy.mode]}
                    {policy.mode === "allowlist" && (
                      <span className="block font-mono text-xs break-all" dir="ltr">
                        {policy.targets.join(", ")}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{c.prior}</dt>
                  <dd>
                    {policy.previous_mode ? c.modes[policy.previous_mode] : c.never}
                    {policy.previous_mode === "allowlist" && (
                      <span className="block font-mono text-xs break-all" dir="ltr">
                        {policy.previous_targets.join(", ")}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{c.changed}</dt>
                  <dd>{policy.changed_at ? formatDateTime(policy.changed_at, locale, "UTC") : c.never}</dd>
                </div>
                {policy.changed_by ? (
                  <div>
                    <dt className="text-muted">{c.actor}</dt>
                    <dd>
                      <bdi className="font-mono text-xs">{policy.changed_by}</bdi>
                    </dd>
                  </div>
                ) : null}
              </dl>
              {access?.aal === "aal2" ? (
                <DashboardPreviewReleaseForm key={policy.revision} locale={locale} policy={policy} />
              ) : (
                <Alert>{c.mfa}</Alert>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={c.registry} description={c.registryHelp} />
            {policy.registry.length ? (
              <ul className="divide-y divide-border px-5 pb-3">
                {policy.registry.map((flag) => (
                  <li key={flag.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <bdi className="font-mono break-all">{flag.key}</bdi>
                    <Badge tone="slate">{flag.is_enabled ? c.stored.on : c.stored.off}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={c.empty} />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
