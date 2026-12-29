import { CampaignPerformance } from "@/features/marketing/campaign-performance";
import { OptimusTable } from "@/components/platform/optimus-table";
import { workspaceListCopy } from "../workspace-marketing-automation-copy";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { FileInput, Inbox, Plus } from "lucide-react";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { Breadcrumb, LinkTabs, PageHeader } from "@/components/ui/page-header";
import { publicEnv } from "@/config/env";
import { integrations } from "@/config/server-env";
import { getCampaigns, memberOptions } from "@/features/crm/lookups";
import { LeadIntakeHealth } from "@/features/marketing/lead-intake-health";
import { saveCampaign, saveWebForm } from "@/features/marketing/actions";
import { campaignOptions } from "@/features/marketing/campaign-lifecycle-model";
import { CopyField, FormToggle, MetaConnectForm, MetaPageRow } from "@/features/marketing/components";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";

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
  const ui = workspaceListCopy(locale);
  const ctx = await requirePermission("marketing.read");
  const t = await getTranslations("marketing");
  const tc = await getTranslations("common");
  const intake = await getTranslations("marketingIntake");
  const formSafety = await getTranslations("workspaceWebFormSafety");
  const tn = await getTranslations("nav");
  const ti = await getTranslations("imports");
  const tp = await getTranslations("campaignPerformance");
  const importStatus = (status: string) => {
    const key = `history${status
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join("")}` as "historyCompleted";
    return ti.has(key) ? ti(key) : status.replace(/_/g, " ");
  };
  const query = await searchParams;
  const requestedTab = first(query.tab);
  const tab = ["meta", "campaigns", "imports", "webhooks"].find((key) => key === requestedTab) ?? "forms";
  const orgId = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const supabase = await createClient();
  const canManage = canWrite(ctx, "integrations.manage") && can(ctx, "integrations.manage");
  const [owners, campaigns] =
    tab === "webhooks" || tab === "imports" ? [[], []] : await Promise.all([memberOptions(orgId), getCampaigns(orgId)]);
  const campaignChoices = campaignOptions(campaigns);
  const canAddCampaign = canWrite(ctx, "marketing.manage");
  const adding = Boolean(first(query.new)) && (tab === "forms" ? canManage : tab === "campaigns" && canAddCampaign);
  const addForm = (
    <Link href="/app/marketing?new=form" className={buttonClass()}>
      <Plus />
      {t("newWebForm")}
    </Link>
  );
  let body: React.ReactNode = null;

  if (tab === "forms") {
    const { data: forms, error: formsError } = await supabase
      .from("web_forms")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at");
    async function create(values: Record<string, unknown>) {
      "use server";
      return saveWebForm(values);
    }
    const endpoint = (key: string) => `${publicEnv.NEXT_PUBLIC_APP_URL}/api/public/forms/${key}`;
    if (adding)
      return (
        <OptimusCreateFrame
          buddy
          title={t("newWebForm")}
          breadcrumbs={
            <Breadcrumb items={[{ label: t("title"), href: "/app/marketing" }, { label: t("newWebForm") }]} />
          }
        >
          <RecordForm
            schema="webForm"
            sections={[
              {
                title: t("newWebForm"),
                fields: [
                  { name: "name", label: tc("name"), required: true, span: 2 },
                  { name: "allowed_origins", label: t("allowedOrigins"), hint: formSafety("originsHint"), span: 2 },
                  { name: "default_owner_id", label: tc("owner"), type: "select", options: owners },
                  { name: "campaign_id", label: t("campaigns"), type: "select", options: campaignChoices },
                  { name: "success_message", label: t("successMessage"), required: true, span: 2 },
                ],
              },
            ]}
            defaultValues={{ success_message: t("successDefault"), default_owner_id: ctx.userId }}
            action={create}
            submitLabel={tc("create")}
            redirectTo="/app/marketing"
            cancelHref="/app/marketing"
          />
        </OptimusCreateFrame>
      );
    const rows = forms ?? [];
    const received = rows.reduce((sum, form) => sum + form.submissions_count, 0);
    body = formsError ? (
      <ErrorState title={ui.error} />
    ) : rows.length === 0 ? (
      <Card>
        <EmptyState title={t("noForms")} body={t("noFormsBody")} action={canManage ? addForm : undefined} />
      </Card>
    ) : (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={intake("forms")}
            value={formatNumber(rows.filter((form) => form.is_active).length, locale)}
            hint={t("formTotal", { total: rows.length })}
            icon={<FileInput />}
            color="money"
          />
          <StatCard
            label={intake("accepted")}
            value={formatNumber(received, locale)}
            hint={t("allTime")}
            icon={<Inbox />}
            color="people"
            detail={{
              name: intake("accepted"),
              explanation: intake("websiteScope"),
              measure: t("submissions"),
              shape: "parts",
              points: rows
                .filter((form) => form.submissions_count > 0)
                .map((form) => ({ label: form.name, value: form.submissions_count }))
                .sort((a, b) => b.value - a.value)
                .slice(0, 10),
            }}
          />
        </div>
        <div className={cn("grid min-w-0 grid-cols-1 items-start gap-4", rows.length > 1 && "xl:grid-cols-2")}>
          {rows.map((f) => (
            <Card key={f.id} className="min-w-0">
              <CardHeader
                title={<bdi>{f.name}</bdi>}
                description={`${t("submissions")}: ${formatNumber(f.submissions_count, locale)}`}
                actions={<FormToggle id={f.id} name={f.name} active={f.is_active} disabled={!canManage} />}
              />
              <CardBody className="space-y-4">
                <div>
                  <p className="mb-1 text-13 font-medium">{t("endpoint")} (POST JSON)</p>
                  <CopyField value={endpoint(f.public_key)} label={t("endpoint")} />
                </div>
                <div>
                  <p className="mb-1 text-13 font-medium">{t("allowedOrigins")}</p>
                  {(f.allowed_origins as string[]).length ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {(f.allowed_origins as string[]).map((origin) => (
                        <li key={origin}>
                          <Badge>
                            <bdi dir="ltr">{origin}</bdi>
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-warning">{t("anyOrigin")}</p>
                  )}
                </div>
                <Disclosure label={t("embedCode")}>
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
                </Disclosure>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>
    );
  } else if (tab === "meta") {
    const { data: pages, error: pagesError } = await supabase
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
        <div
          className={cn(
            "grid min-w-0 grid-cols-1 items-start gap-4",
            canManage && integrations.encryption && "xl:grid-cols-2",
          )}
        >
          <Card className="min-w-0">
            <CardHeader title={t("metaPages")} />
            {pagesError ? (
              <ErrorState title={ui.error} />
            ) : (pages ?? []).length === 0 ? (
              <EmptyState title={t("noPages")} body={t("noPagesBody")} />
            ) : (
              <ul className="divide-y divide-border">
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
            )}
            <div className="border-t border-border p-4 sm:px-5">
              <p className="mb-1 text-13 font-medium">{t("webhookAddress")}</p>
              <CopyField value={`${publicEnv.NEXT_PUBLIC_APP_URL}/api/webhooks/meta`} label={t("webhookAddress")} />
            </div>
          </Card>
          {canManage && integrations.encryption ? (
            <Card className="min-w-0">
              <CardHeader title={t("connectPage")} description={t("connectHint")} />
              <MetaConnectForm owners={owners} campaigns={campaignChoices} />
            </Card>
          ) : null}
        </div>
      </div>
    );
  } else if (tab === "campaigns") {
    async function create(values: Record<string, unknown>) {
      "use server";
      return saveCampaign(values);
    }
    if (adding)
      return (
        <OptimusCreateFrame
          buddy
          title={t("newCampaign")}
          breadcrumbs={
            <Breadcrumb
              items={[
                { label: t("title"), href: "/app/marketing" },
                { label: t("campaigns"), href: "/app/marketing?tab=campaigns" },
                { label: t("newCampaign") },
              ]}
            />
          }
        >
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
                    options: (["meta", "google", "email", "website", "event", "referral", "other"] as const).map(
                      (c) => ({
                        value: c,
                        label: tp(`channels.${c}`),
                      }),
                    ),
                  },
                  {
                    name: "status",
                    label: tc("status"),
                    type: "select",
                    required: true,
                    options: (["draft", "active", "paused", "completed"] as const).map((c) => ({
                      value: c,
                      label: tp(`statuses.${c}`),
                    })),
                  },
                  { name: "budget", label: t("budget"), type: "currency", currency: ctx.organization.currency },
                  { name: "utm_campaign", label: "utm_campaign" },
                  { name: "starts_on", label: tc("from"), type: "date" },
                  { name: "ends_on", label: tc("to"), type: "date" },
                ],
              },
            ]}
            defaultValues={{ channel: "meta", status: "active" }}
            action={create}
            submitLabel={tc("create")}
            redirectTo="/app/marketing?tab=campaigns"
            cancelHref="/app/marketing?tab=campaigns"
          />
        </OptimusCreateFrame>
      );
    body = <CampaignPerformance ctx={ctx} locale={locale} params={query} />;
  } else if (tab === "imports") {
    const { data: jobs, error } = await supabase
      .from("import_jobs")
      .select("id, entity, status, total_rows, imported_rows, failed_rows, duplicate_rows, invalid_rows, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50);
    body = error ? (
      <ErrorState title={ui.error} />
    ) : (
      <OptimusTable
        adjustable
        id="workspace-marketing-imports"
        columns={[
          { key: "entity", label: ui.entity, required: true },
          { key: "time", label: ui.time },
          { key: "total", label: ui.total },
          { key: "imported", label: ui.imported },
          { key: "failed", label: ui.failed },
          { key: "duplicates", label: ui.duplicates },
          { key: "status", label: tc("status") },
          { key: "actions", label: ui.actions, required: true },
        ]}
        labels={{ ...ui, empty: tc("noData") }}
        emptyState={<EmptyState title={t("noImports")} body={t("noImportsBody")} />}
        rows={(jobs ?? []).map((j) => ({
          key: j.id,
          cells: {
            entity:
              j.entity === "lead"
                ? tn("leads")
                : j.entity === "contact"
                  ? tn("contacts")
                  : j.entity === "company"
                    ? tn("companies")
                    : tn("products"),
            time: formatDateTime(j.created_at, locale, tz),
            total: formatNumber(j.total_rows, locale),
            imported: formatNumber(j.imported_rows, locale),
            failed: formatNumber(j.failed_rows + j.invalid_rows, locale),
            duplicates: formatNumber(j.duplicate_rows, locale),
            status: (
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
                label={importStatus(j.status)}
              />
            ),
            actions: (
              <a href={`/api/imports/${j.id}/errors`} className="text-sm font-medium text-primary hover:underline">
                {ti("downloadErrors")}
              </a>
            ),
          },
        }))}
      />
    );
  } else {
    body = <LeadIntakeHealth ctx={ctx} locale={locale} params={query} />;
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          tab === "forms" && canManage ? (
            addForm
          ) : tab === "campaigns" && canAddCampaign ? (
            <Link href="/app/marketing?tab=campaigns&new=campaign" className={buttonClass()}>
              <Plus />
              {t("newCampaign")}
            </Link>
          ) : undefined
        }
      />
      <LinkTabs
        active={tab}
        tabs={[
          { key: "forms", label: t("webForms"), href: "/app/marketing" },
          { key: "meta", label: t("meta"), href: "/app/marketing?tab=meta" },
          { key: "campaigns", label: t("campaigns"), href: "/app/marketing?tab=campaigns" },
          { key: "imports", label: t("imports"), href: "/app/marketing?tab=imports" },
          { key: "webhooks", label: intake("title"), href: "/app/marketing?tab=webhooks" },
        ]}
      />
      {body}
    </>
  );
}
