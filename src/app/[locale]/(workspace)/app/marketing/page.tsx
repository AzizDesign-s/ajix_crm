import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { publicEnv } from "@/config/env";
import { integrations } from "@/config/server-env";
import { getCampaigns, memberOptions } from "@/features/crm/lookups";
import { saveCampaign, saveWebForm } from "@/features/marketing/actions";
import { CopyField, FormToggle, MetaConnectForm, MetaPageRow } from "@/features/marketing/components";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("marketing");
  return { title: t("title") };
}

export default async function MarketingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("marketing.read");
  const t = await getTranslations("marketing");
  const tc = await getTranslations("common");
  const ti = await getTranslations("imports");
  const tab = first((await searchParams).tab) ?? "forms";
  const orgId = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const supabase = await createClient();
  const canManage = canWrite(ctx, "integrations.manage") && can(ctx, "integrations.manage");
  const [owners, campaigns] = await Promise.all([memberOptions(orgId), getCampaigns(orgId)]);
  const campaignOptions = campaigns.map((c) => ({ value: c.id, label: c.name }));
  let body: React.ReactNode = null;

  if (tab === "forms") {
    const { data: forms } = await supabase
      .from("web_forms")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at");
    async function create(values: Record<string, unknown>) {
      "use server";
      return saveWebForm(values);
    }
    const endpoint = (key: string) => `${publicEnv.NEXT_PUBLIC_APP_URL}/api/public/forms/${key}`;
    body = (
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <div className="space-y-4">
          {(forms ?? []).length === 0 ? (
            <Card>
              <CardBody className="text-center text-sm text-muted">—</CardBody>
            </Card>
          ) : null}
          {(forms ?? []).map((f) => (
            <Card key={f.id}>
              <CardHeader
                title={f.name}
                description={`${t("submissions")}: ${f.submissions_count}`}
                actions={<FormToggle id={f.id} active={f.is_active} disabled={!canManage} />}
              />
              <CardBody className="space-y-3">
                <div>
                  <p className="mb-1 text-xs font-medium text-muted">{t("endpoint")} (POST JSON)</p>
                  <CopyField value={endpoint(f.public_key)} label={t("endpoint")} />
                </div>
                <p className="text-xs text-muted">
                  {t("allowedOrigins")}: {(f.allowed_origins as string[]).join(", ") || "—"}
                </p>
                <details>
                  <summary className="cursor-pointer text-xs font-medium text-primary">{t("embedCode")}</summary>
                  <pre
                    className="mt-2 overflow-x-auto rounded-lg bg-surface-muted p-3 text-2xs"
                    dir="ltr"
                  >{`<form id="ajix-form">
  <input name="first_name" required>
  <input name="last_name">
  <input name="email" type="email">
  <input name="phone">
  <textarea name="message"></textarea>
  <input name="website_url" style="display:none" tabindex="-1" autocomplete="off">
  <button>Send</button>
</form>
<script>
document.getElementById("ajix-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.utm = Object.fromEntries(new URLSearchParams(location.search));
  const res = await fetch("${endpoint(f.public_key)}", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data)
  });
  alert((await res.json()).message);
});
</script>`}</pre>
                </details>
              </CardBody>
            </Card>
          ))}
        </div>
        {canManage ? (
          <RecordForm
            schema="webForm"
            sections={[
              {
                title: t("newWebForm"),
                fields: [
                  { name: "name", label: tc("name"), required: true, span: 2 },
                  { name: "allowed_origins", label: t("allowedOrigins"), hint: "https://www.example.com", span: 2 },
                  { name: "default_owner_id", label: tc("owner"), type: "select", options: owners },
                  { name: "campaign_id", label: t("campaigns"), type: "select", options: campaignOptions },
                  { name: "success_message", label: tc("description"), required: true, span: 2 },
                ],
              },
            ]}
            defaultValues={{ success_message: "Thank you. We will contact you shortly.", default_owner_id: ctx.userId }}
            action={create}
            submitLabel={tc("create")}
          />
        ) : null}
      </div>
    );
  } else if (tab === "meta") {
    const { data: pages } = await supabase
      .from("meta_page_connections")
      .select("id, page_id, page_name, is_active")
      .eq("organization_id", orgId);
    body = (
      <div className="space-y-4">
        {!integrations.meta ? (
          <Alert tone="warning" title={tc("configurationRequired")}>
            {t("metaNotConfigured")}
          </Alert>
        ) : null}
        {!integrations.encryption ? <Alert tone="warning">{t("encryptionNotConfigured")}</Alert> : null}
        <Card>
          <CardHeader
            title={t("metaPages")}
            description={`Webhook: ${publicEnv.NEXT_PUBLIC_APP_URL}/api/webhooks/meta`}
          />
          <ul className="divide-y divide-border">
            {(pages ?? []).length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted">—</li> : null}
            {(pages ?? []).map((p) => (
              <MetaPageRow
                key={p.id}
                id={p.id}
                name={p.page_name}
                pageId={p.page_id}
                active={p.is_active}
                canManage={canManage}
              />
            ))}
          </ul>
          {canManage && integrations.encryption ? (
            <MetaConnectForm owners={owners} campaigns={campaignOptions} />
          ) : null}
        </Card>
      </div>
    );
  } else if (tab === "campaigns") {
    async function create(values: Record<string, unknown>) {
      "use server";
      return saveCampaign(values);
    }
    const { data: rows } = await supabase
      .from("campaigns")
      .select("id, name, channel, status, budget, currency, starts_on, ends_on, utm_campaign, leads(count)")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false });
    body = (
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <Card>
          <ul className="divide-y divide-border">
            {(rows ?? []).length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
            {(rows ?? []).map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{c.name}</p>
                  <p className="text-xs text-muted">
                    {c.channel} · {c.utm_campaign ?? "—"} ·{" "}
                    {(c.leads as unknown as { count: number }[])?.[0]?.count ?? 0} leads
                  </p>
                </div>
                <StatusBadge
                  status={c.status === "active" ? "active" : c.status === "completed" ? "completed" : "draft"}
                  label={c.status}
                />
                <span className="tabular">{formatCurrency(c.budget, c.currency, locale)}</span>
              </li>
            ))}
          </ul>
        </Card>
        {canWrite(ctx, "marketing.manage") ? (
          <RecordForm
            schema="campaign"
            sections={[
              {
                title: t("newCampaign"),
                fields: [
                  { name: "name", label: tc("name"), required: true, span: 2 },
                  {
                    name: "channel",
                    label: t("channel"),
                    type: "select",
                    required: true,
                    options: ["meta", "google", "email", "website", "event", "referral", "other"].map((c) => ({
                      value: c,
                      label: c,
                    })),
                  },
                  {
                    name: "status",
                    label: tc("status"),
                    type: "select",
                    required: true,
                    options: ["draft", "active", "paused", "completed"].map((c) => ({ value: c, label: c })),
                  },
                  { name: "budget", label: t("budget"), type: "currency" },
                  { name: "utm_campaign", label: "utm_campaign" },
                  { name: "starts_on", label: tc("from"), type: "date" },
                  { name: "ends_on", label: tc("to"), type: "date" },
                ],
              },
            ]}
            defaultValues={{ channel: "meta", status: "active" }}
            action={create}
            submitLabel={tc("create")}
          />
        ) : null}
      </div>
    );
  } else if (tab === "imports") {
    const { data: jobs } = await supabase
      .from("import_jobs")
      .select(
        "id, entity, file_name, status, total_rows, imported_rows, failed_rows, duplicate_rows, invalid_rows, created_at",
      )
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50);
    body = (
      <Card>
        <ul className="divide-y divide-border">
          {(jobs ?? []).length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
          {(jobs ?? []).map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{j.file_name}</p>
                <p className="text-xs text-muted">
                  {j.entity} · {formatDateTime(j.created_at, locale, tz)} · {j.total_rows} rows · ✓ {j.imported_rows} ·
                  ✕ {j.failed_rows + j.invalid_rows} · ≈ {j.duplicate_rows}
                </p>
              </div>
              <StatusBadge
                status={
                  j.status === "completed"
                    ? "succeeded"
                    : j.status === "completed_with_errors"
                      ? "pending"
                      : j.status === "failed"
                        ? "failed"
                        : "queued"
                }
                label={j.status.replace(/_/g, " ")}
              />
              <a href={`/api/imports/${j.id}/errors`} className="text-xs text-primary hover:underline">
                {ti("downloadErrors")}
              </a>
            </li>
          ))}
        </ul>
      </Card>
    );
  } else {
    const { data: events } = await supabase
      .from("webhook_events")
      .select("id, provider, event_id, status, signature_valid, error, received_at")
      .eq("organization_id", orgId)
      .order("received_at", { ascending: false })
      .limit(100);
    body = (
      <Card>
        <ul className="divide-y divide-border">
          {(events ?? []).length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
          {(events ?? []).map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
              <span className="font-mono text-xs">{e.provider}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{e.event_id}</span>
              {e.error ? <span className="text-xs text-danger">{e.error}</span> : null}
              <StatusBadge status={e.status} label={e.status} />
              <span className="text-xs text-muted">{formatDateTime(e.received_at, locale, tz)}</span>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={t("title")} />
      <LinkTabs
        active={tab}
        tabs={[
          { key: "forms", label: t("webForms"), href: "/app/marketing" },
          { key: "meta", label: t("meta"), href: "/app/marketing?tab=meta" },
          { key: "campaigns", label: t("campaigns"), href: "/app/marketing?tab=campaigns" },
          { key: "imports", label: t("imports"), href: "/app/marketing?tab=imports" },
          { key: "webhooks", label: t("webhookLogs"), href: "/app/marketing?tab=webhooks" },
        ]}
      />
      {body}
    </>
  );
}
