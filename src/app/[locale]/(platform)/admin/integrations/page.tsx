import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { integrations } from "@/config/server-env";
import { RetryJobButton } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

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
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const tab = first((await searchParams).tab) === "jobs" ? "jobs" : "webhooks";
  const supabase = await createClient();
  const status = [
    { key: "Supabase service role (server only)", ok: integrations.serviceRole },
    { key: "Resend (email)", ok: integrations.email },
    { key: "Meta Lead Ads (app secret + verify token)", ok: integrations.meta },
    { key: "Token encryption key", ok: integrations.encryption },
    { key: "Cron secret", ok: integrations.cron },
  ];
  let list: React.ReactNode;
  if (tab === "jobs") {
    const { data: jobs } = await supabase
      .from("background_jobs")
      .select("id, type, status, attempts, max_attempts, last_error, run_at, created_at")
      .order("created_at", { ascending: false })
      .limit(150);
    list = (
      <ul className="divide-y divide-border">
        {(jobs ?? []).length === 0 ? (
          <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
        ) : null}
        {(jobs ?? []).map((j) => (
          <li key={j.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
            <span className="font-mono text-xs">{j.type}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-danger">{j.last_error ?? ""}</span>
            <span className="text-xs text-muted">
              {j.attempts}/{j.max_attempts}
            </span>
            <StatusBadge
              status={
                j.status === "succeeded"
                  ? "succeeded"
                  : j.status === "queued" || j.status === "running"
                    ? "queued"
                    : "failed"
              }
              label={j.status}
            />
            <span className="text-xs text-muted">{formatDateTime(j.created_at, locale)}</span>
            {(j.status === "failed" || j.status === "dead") && canPlatform(access, "integrations.manage") ? (
              <RetryJobButton jobId={j.id} />
            ) : null}
          </li>
        ))}
      </ul>
    );
  } else {
    const { data: events } = await supabase
      .from("webhook_events")
      .select("id, provider, event_id, status, signature_valid, error, received_at, organizations(name)")
      .order("received_at", { ascending: false })
      .limit(150);
    list = (
      <ul className="divide-y divide-border">
        {(events ?? []).length === 0 ? (
          <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
        ) : null}
        {(events ?? []).map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
            <span className="font-mono text-xs">{e.provider}</span>
            <span className="text-xs">{(e.organizations as unknown as { name: string } | null)?.name ?? "—"}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">
              {e.event_id}
              {e.error ? ` · ${e.error}` : ""}
            </span>
            <StatusBadge
              status={e.status}
              label={`${e.status}${e.signature_valid === false ? " · bad signature" : ""}`}
            />
            <span className="text-xs text-muted">{formatDateTime(e.received_at, locale)}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <>
      <PageHeader title={tn("integrations")} />
      <Card className="mb-4">
        <CardHeader title={t("integrationStatus")} description={t("integrationEnvNote")} />
        <ul className="grid gap-2 px-5 pb-4 sm:grid-cols-2 lg:grid-cols-3">
          {status.map((s) => (
            <li key={s.key} className="flex items-center justify-between rounded-md bg-surface-muted px-3 py-2 text-sm">
              {s.key}
              <StatusBadge status={s.ok ? "active" : "pending"} label={s.ok ? tc("configured") : tc("notConfigured")} />
            </li>
          ))}
        </ul>
      </Card>
      <LinkTabs
        active={tab}
        tabs={[
          { key: "webhooks", label: t("webhooks"), href: "/admin/integrations" },
          { key: "jobs", label: t("jobs"), href: "/admin/integrations?tab=jobs" },
        ]}
      />
      <Card>{list}</Card>
    </>
  );
}
