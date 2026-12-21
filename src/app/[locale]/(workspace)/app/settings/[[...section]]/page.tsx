import { SlidersHorizontal } from "lucide-react";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { CURRENCIES, TIMEZONES } from "@/config/site";
import { getLeadSources, getLeadStatuses, getPipelines, getTags, memberNameMap } from "@/features/crm/lookups";
import { saveCustomField, saveOrganizationProfile } from "@/features/settings/actions";
import {
  CustomFieldToggle,
  LeadConfigEditor,
  LogoUploader,
  ModuleToggle,
  OrganizationSettingsForm,
  PipelineEditor,
  SupportGrantActions,
  TagsEditor,
} from "@/features/settings/components";
import { Link } from "@/i18n/navigation";
import { go } from "@/lib/auth/redirect";
import { getWorkspace } from "@/lib/auth/workspace";
import { can, canWrite, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatBytes, formatDate, formatDateTime } from "@/lib/utils";

const SECTIONS = [
  { key: "general", labelKey: "general", permission: "settings.manage" },
  { key: "modules", labelKey: "modules", permission: "settings.manage" },
  { key: "pipelines", labelKey: "pipelines", permission: "pipelines.manage" },
  { key: "leads", labelKey: "leadConfig", permission: "settings.manage" },
  { key: "custom-fields", labelKey: "customFields", permission: "customization.manage" },
  { key: "subscription", labelKey: "subscription", permission: "settings.manage" },
  { key: "support-access", labelKey: "supportAccess", permission: "settings.manage" },
  { key: "audit", labelKey: "audit", permission: "audit.read" },
  { key: "data", labelKey: "dataManagement", permission: "settings.manage" },
] as const;

export async function generateMetadata() {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default async function SettingsPage({ params }: { params: Promise<{ locale: string; section?: string[] }> }) {
  const { locale, section } = await params;
  const ctx = await getWorkspace();
  const t = await getTranslations("settings");
  const tc = await getTranslations("common");
  const ta = await getTranslations("admin");
  const tco = await getTranslations("companies");
  const visible = SECTIONS.filter((s) => can(ctx, s.permission));
  if (visible.length === 0) return go("/unauthorized");
  const key = section?.[0] ?? visible[0]!.key;
  const current = visible.find((s) => s.key === key);
  if (!current) {
    if (SECTIONS.some((s) => s.key === key)) return go("/unauthorized");
    notFound();
  }
  const supabase = await createClient();
  const orgId = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const writable = ctx.accessLevel === "write";
  let body: React.ReactNode = null;

  if (key === "general") {
    const [{ data: org }, { data: settings }] = await Promise.all([
      supabase.from("organizations").select("*").eq("id", orgId).single(),
      supabase.from("organization_settings").select("*").eq("organization_id", orgId).single(),
    ]);
    const logoPath = (org?.branding as { logo_path?: string } | null)?.logo_path;
    const logoUrl = logoPath
      ? ((await supabase.storage.from("org-branding").createSignedUrl(logoPath, 3600)).data?.signedUrl ?? null)
      : null;
    const ts = (settings?.tax_settings ?? {}) as Record<string, unknown>;
    const qs = (settings?.quotation_settings ?? {}) as Record<string, unknown>;
    const bh = (settings?.business_hours ?? {}) as Record<string, unknown>;
    async function saveProfile(values: Record<string, unknown>) {
      "use server";
      return saveOrganizationProfile(values);
    }
    body = (
      <div className="space-y-4">
        <Card>
          <CardHeader title={t("logo")} />
          <CardBody>
            <LogoUploader logoUrl={logoUrl} disabled={!writable} />
          </CardBody>
        </Card>
        <RecordForm
          schema="organization"
          readOnly={!writable}
          sections={[
            {
              title: t("general"),
              fields: [
                { name: "name", label: t("organizationName"), required: true, span: 2 },
                { name: "industry", label: tco("industry") },
                { name: "website", label: tc("website"), type: "url" },
                { name: "contact_name", label: tc("name") },
                { name: "contact_email", label: tc("email"), type: "email" },
                { name: "contact_phone", label: tc("phone"), type: "tel" },
                { name: "tax_registration_number", label: tco("trn") },
                { name: "address", label: tc("address"), span: 2 },
                { name: "city", label: tc("city") },
                {
                  name: "timezone",
                  label: t("timezone"),
                  type: "select",
                  required: true,
                  options: TIMEZONES.map((z) => ({ value: z, label: z })),
                },
                {
                  name: "currency",
                  label: tc("currency"),
                  type: "select",
                  required: true,
                  options: CURRENCIES.map((c) => ({ value: c, label: c })),
                },
                {
                  name: "default_locale",
                  label: t("defaultLanguage"),
                  type: "select",
                  required: true,
                  options: [
                    { value: "en", label: "English" },
                    { value: "ar", label: "العربية" },
                  ],
                },
              ],
            },
          ]}
          defaultValues={org ?? {}}
          action={saveProfile}
          submitLabel={tc("saveChanges")}
        />
        <OrganizationSettingsForm
          disabled={!writable}
          initial={{
            fiscal_year_start_month: settings?.fiscal_year_start_month ?? 1,
            date_format: settings?.date_format ?? "dd/MM/yyyy",
            vat_enabled: Boolean(ts.vat_enabled ?? true),
            default_rate: Number(ts.default_rate ?? 5),
            tax_label: String(ts.tax_label ?? "VAT"),
            approval_required: Boolean(qs.approval_required ?? true),
            validity_days: Number(qs.validity_days ?? 30),
            prefix: String(qs.prefix ?? "QT"),
            default_terms: String(qs.default_terms ?? ""),
            business_start: String(bh.start ?? "09:00"),
            business_end: String(bh.end ?? "18:00"),
          }}
        />
      </div>
    );
  } else if (key === "modules") {
    const [{ data: modules }, { data: activations }, { data: deps }] = await Promise.all([
      supabase
        .from("modules")
        .select("key, name, name_ar, description, category, sort_order")
        .neq("category", "system")
        .order("sort_order"),
      supabase.from("organization_module_activations").select("module_key, is_active").eq("organization_id", orgId),
      supabase.from("module_dependencies").select("module_key, depends_on"),
    ]);
    const active = new Map((activations ?? []).map((a) => [a.module_key, a.is_active]));
    body = (
      <Card>
        <ul className="divide-y divide-border">
          {(modules ?? []).map((m) => {
            const entitled = active.has(m.key) || ctx.modules.includes(m.key);
            const requires = (deps ?? []).filter((d) => d.module_key === m.key).map((d) => d.depends_on);
            return (
              <li key={m.key} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {locale === "ar" && m.name_ar ? m.name_ar : m.name}
                    <Badge tone={m.category === "optional" ? "violet" : "slate"}>{m.category}</Badge>
                    {!entitled ? <Badge tone="amber">{t("moduleNotEntitled")}</Badge> : null}
                  </p>
                  <p className="text-xs text-muted">
                    {m.description}
                    {requires.length ? ` · ${t("moduleDependsOn", { modules: requires.join(", ") })}` : ""}
                  </p>
                </div>
                <ModuleToggle
                  moduleKey={m.key}
                  active={ctx.modules.includes(m.key)}
                  entitled={entitled}
                  disabled={!writable}
                />
              </li>
            );
          })}
        </ul>
      </Card>
    );
  } else if (key === "pipelines") {
    const pipelines = await getPipelines(orgId);
    body = <PipelineEditor pipelines={pipelines} canManage={canWrite(ctx, "pipelines.manage")} />;
  } else if (key === "leads") {
    const [statuses, sources, tags] = await Promise.all([
      getLeadStatuses(orgId),
      getLeadSources(orgId),
      getTags(orgId),
    ]);
    body = (
      <div className="space-y-4">
        <LeadConfigEditor
          statuses={statuses.filter((s) => s.category !== "converted")}
          sources={sources}
          canManage={canWrite(ctx, "settings.manage")}
        />
        {hasModule(ctx, "customization") ? (
          <Card>
            <CardHeader title={t("tags")} />
            <TagsEditor tags={tags} canManage={canWrite(ctx, "customization.manage")} />
          </Card>
        ) : null}
      </div>
    );
  } else if (key === "custom-fields") {
    const { data: fields } = await supabase
      .from("custom_field_definitions")
      .select("*")
      .eq("organization_id", orgId)
      .order("entity")
      .order("sort_order");
    const tf = await getTranslations("customFields");
    async function create(values: Record<string, unknown>) {
      "use server";
      return saveCustomField(values);
    }
    body = (
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <Card>
          <ul className="divide-y divide-border">
            {(fields ?? []).length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
            {(fields ?? []).map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-5 py-3">
                <Badge>{f.entity}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {f.label} {f.is_required ? <span className="text-danger">*</span> : null}
                  </p>
                  <p className="font-mono text-xs text-muted">
                    {f.key} · {f.field_type}
                  </p>
                </div>
                <CustomFieldToggle id={f.id} active={f.is_active} disabled={!canWrite(ctx, "customization.manage")} />
              </li>
            ))}
          </ul>
        </Card>
        {canWrite(ctx, "customization.manage") ? (
          <RecordForm
            schema="customField"
            sections={[
              {
                title: tf("new"),
                fields: [
                  {
                    name: "entity",
                    label: tf("entity"),
                    type: "select",
                    required: true,
                    options: ["lead", "contact", "company", "deal", "product"].map((e) => ({ value: e, label: e })),
                  },
                  {
                    name: "field_type",
                    label: tf("fieldType"),
                    type: "select",
                    required: true,
                    options: [
                      "text",
                      "textarea",
                      "number",
                      "currency",
                      "date",
                      "boolean",
                      "select",
                      "email",
                      "phone",
                      "url",
                    ].map((e) => ({ value: e, label: e })),
                  },
                  { name: "label", label: tf("label"), required: true },
                  { name: "label_ar", label: tf("labelAr") },
                  { name: "key", label: tf("key"), required: true, hint: "e.g. property_type" },
                  { name: "options", label: tf("options"), showWhen: { field: "field_type", in: ["select"] } },
                  { name: "is_required", label: tf("isRequired"), type: "checkbox", span: 2 },
                ],
              },
            ]}
            defaultValues={{ entity: "lead", field_type: "text" }}
            action={create}
            submitLabel={tc("create")}
          />
        ) : null}
      </div>
    );
  } else if (key === "subscription") {
    const sub = ctx.subscription;
    const [{ data: invoices }, { data: history }] = await Promise.all([
      supabase
        .from("billing_invoices")
        .select("id, invoice_number, status, total, balance_due, currency, due_date")
        .eq("organization_id", orgId)
        .order("issue_date", { ascending: false })
        .limit(20),
      supabase
        .from("subscription_history")
        .select("event, to_status, created_at")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    body = (
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("planDetails")} />
          <CardBody>
            <DescriptionList
              items={[
                { label: t("planDetails"), value: sub?.package_name ?? "—" },
                {
                  label: tc("status"),
                  value: sub ? (
                    <StatusBadge status={sub.status} label={ta(`subStatus.${sub.status}` as "subStatus.active")} />
                  ) : (
                    "—"
                  ),
                },
                { label: t("renewal"), value: formatDate(sub?.current_period_end, locale, tz) },
                { label: t("trialEnds"), value: formatDate(sub?.trial_ends_at, locale, tz) },
                {
                  label: ta("userLimit"),
                  value: sub?.user_limit ? `${sub.seats_used} / ${sub.user_limit}` : String(sub?.seats_used ?? "—"),
                },
                {
                  label: t("storageUsed"),
                  value: `${formatBytes(ctx.organization.storage_used_bytes)}${sub?.storage_limit_mb ? ` / ${formatBytes(sub.storage_limit_mb * 1024 * 1024)}` : ""}`,
                },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={ta("history")} />
          <ul className="divide-y divide-border">
            {(history ?? []).map((h, i) => (
              <li key={i} className="flex justify-between px-5 py-2 text-sm">
                <span>{h.event.replace(/_/g, " ")}</span>
                <span className="text-xs text-muted">{formatDateTime(h.created_at, locale, tz)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title={ta("invoiceStatus.issued")} />
          <ul className="divide-y divide-border">
            {(invoices ?? []).length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted">—</li> : null}
            {(invoices ?? []).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="font-mono text-xs">{i.invoice_number}</span>
                <StatusBadge status={i.status} label={ta(`invoiceStatus.${i.status}` as "invoiceStatus.paid")} />
                <span className="tabular">
                  {i.currency} {Number(i.total).toFixed(2)}
                </span>
                <span className="text-xs text-muted">
                  {ta("dueDate")} {formatDate(i.due_date, locale)}
                </span>
                <a className="text-xs text-primary hover:underline" href={`/api/invoices/${i.id}/pdf`}>
                  PDF
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else if (key === "support-access") {
    const [{ data: grants }, names] = await Promise.all([
      supabase
        .from("support_access_grants")
        .select("id, reason, module_scope, duration_hours, status, expires_at, created_at, requested_by")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
      memberNameMap(orgId),
    ]);
    body = (
      <div className="space-y-4">
        <Alert>{t("supportAccessIntro")}</Alert>
        <Card>
          <ul className="divide-y divide-border">
            {(grants ?? []).length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
            {(grants ?? []).map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{g.reason}</p>
                  <p className="text-xs text-muted">
                    {t("requestedBy")}: {names.get(g.requested_by) ?? "AJIX Support"} · {t("modulesScope")}:{" "}
                    {(g.module_scope as string[]).join(", ")} · {g.duration_hours}h ·{" "}
                    {formatDateTime(g.created_at, locale, tz)}
                    {g.expires_at ? ` · ${t("expiresAt")} ${formatDateTime(g.expires_at, locale, tz)}` : ""}
                  </p>
                </div>
                <StatusBadge status={g.status} label={g.status} />
                {writable ? <SupportGrantActions id={g.id} status={g.status} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else if (key === "audit") {
    const [{ data: logs }, names] = await Promise.all([
      supabase
        .from("audit_logs")
        .select("id, action, entity_type, summary, actor_id, actor_type, created_at, changes")
        .eq("organization_id", orgId)
        .eq("scope", "organization")
        .order("created_at", { ascending: false })
        .limit(150),
      memberNameMap(orgId),
    ]);
    body = (
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("date")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {ta("actor")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {ta("action")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {ta("changes")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(logs ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 whitespace-nowrap text-muted">{formatDateTime(l.created_at, locale, tz)}</td>
                  <td className="px-4 py-2">{l.actor_id ? (names.get(l.actor_id) ?? l.actor_type) : tc("system")}</td>
                  <td className="px-4 py-2 font-mono text-xs">{l.action}</td>
                  <td className="max-w-md truncate px-4 py-2 text-xs text-muted">
                    {l.summary ?? (l.changes ? Object.keys(l.changes as object).join(", ") : "")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    );
  } else if (key === "data") {
    const exports = [
      ["leads", "leads.export"],
      ["contacts", "contacts.export"],
      ["companies", "companies.export"],
      ["deals", "deals.export"],
      ["products", "products.export"],
    ].filter(([, p]) => can(ctx, p!));
    body = (
      <Card>
        <CardHeader title={t("exportData")} description={t("exportDataHint")} />
        <CardBody className="flex flex-wrap gap-2">
          {exports.map(([entity]) => (
            <a key={entity} href={`/api/export/${entity}`} className={buttonClass("outline")}>
              {entity} · CSV
            </a>
          ))}
        </CardBody>
      </Card>
    );
  }

  return (
    <>
      <WorkspaceAdminHeader
        icon={<SlidersHorizontal />}
        title={t("title")}
        description={t(visible.find((item) => item.key === key)?.labelKey ?? visible[0]!.labelKey)}
      />
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav
          aria-label={t("title")}
          className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-2 lg:flex-col"
        >
          {visible.map((s) => (
            <Link
              key={s.key}
              href={`/app/settings/${s.key}`}
              aria-current={s.key === key ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-lg px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
                s.key === key
                  ? "bg-primary-soft font-medium text-primary-soft-foreground"
                  : "text-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              {t(s.labelKey)}
            </Link>
          ))}
        </nav>
        <div className="min-w-0">{body}</div>
      </div>
    </>
  );
}
