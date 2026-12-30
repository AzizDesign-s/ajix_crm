import { InvoiceDesignPicker } from "@/features/billing/invoice-design-picker";
import { WorkspaceHolidays } from "@/features/settings/workspace-holidays";
import { holidayRows } from "@/features/settings/workspace-holidays-model";
import { WorkspaceRestrictedSeatSummary } from "@/features/platform/workspace-restricted-seat-summary";
import { LeadOwnerCapacitySettings } from "@/features/leads/owner-capacity";
import { supportGrantHistoryCopy } from "@/features/support/workspace-grant-history-model";
import { readStageAccess } from "@/features/deals/stage-access-read";
import { QuoteTermsTemplateSettings } from "@/features/quotations/terms-template-settings";
import { QuotationDesignSettings, QuotationNumberSettings } from "@/features/quotations/document-settings";
import { quotationDesign, quotationNumbering } from "@/features/quotations/document-settings-model";
import { quoteTermsTemplate } from "@/features/quotations/terms-template-model";
import { DiscountApprovalSettings } from "@/features/quotations/discount-approval-settings";
import { WorkspaceModuleAvailability } from "@/features/settings/workspace-module-availability";
import { LeadScoreSettings } from "@/features/leads/lead-score-panel";
import { LeadReasonSettings } from "@/features/leads/qualification-settings";
import { PackageChangePanel } from "@/features/platform/package-change-panel";
import { WorkspaceDataManagement } from "@/features/settings/workspace-data-management";
import { relatedSettings, SETTINGS_GROUPS, SETTINGS_SECTIONS as SECTIONS } from "@/features/settings/settings-sections";
import { IntegrationDirectory } from "@/features/settings/integration-directory";
import { EmployeeSignIns } from "@/features/settings/employee-sign-ins";
import { canSeeEmployeeSignIns } from "@/features/settings/employee-sign-ins-model";
import { PageHeader, LinkTabs } from "@/components/ui/page-header";
import { WorkspaceAuditViewer } from "@/features/settings/workspace-audit-viewer";
import { DisplayFormatsForm } from "@/features/settings/display-formats";
import { workspaceFormats } from "@/lib/format-preferences";
import { RecordLayoutSettings } from "@/features/customization/record-layout-settings";
import { first, type SearchParams } from "@/lib/list-params";
import { RestrictedCapacityInquiryPanel } from "@/features/platform/restricted-capacity-inquiry-panel";
import { WorkspaceLicenseRequestPanel } from "@/features/platform/workspace-license-request-panel";
import { WorkspaceSeatSummary } from "@/features/platform/workspace-seat-summary";
import { subscriptionHistoryPage, workspaceBillingCycle } from "@/features/settings/workspace-subscription-model";
import { WorkspaceSubscriptionHistory } from "@/features/settings/workspace-subscription-history";
import { WorkspaceStorageQuota } from "@/features/settings/workspace-storage-quota";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { CURRENCIES, TIMEZONES } from "@/config/site";
import { getLeadSources, getLeadStatuses, getAllPipelines, getTags, memberNameMap } from "@/features/crm/lookups";
import { saveCustomField, saveOrganizationProfile } from "@/features/settings/actions";
import {
  CustomFieldToggle,
  LeadConfigEditor,
  LogoUploader,
  OrganizationSettingsForm,
  PipelineEditor,
  SupportGrantActions,
  TagsEditor,
} from "@/features/settings/components";
import { Link } from "@/i18n/navigation";
import { go } from "@/lib/auth/redirect";
import { getWorkspace } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { businessProfileSnapshot } from "@/features/settings/workspace-business-profile-model";
import { WorkspaceBusinessProfile } from "@/features/settings/workspace-business-profile";
import { WorkspaceProfileHistory } from "@/features/settings/workspace-profile-history";
import { WorkspaceOwnerTransfer, type OwnerTransferOption } from "@/features/settings/workspace-owner-transfer";
import { entityName } from "@/features/roles/access-names";
import { can, canWrite, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const GENERAL_PARTS = ["company", "legal", "formats", "hours", "quotations", "design", "ownership"] as const;

export async function generateMetadata() {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; section?: string[] }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, section } = await params;
  const ctx = await getWorkspace();
  const t = await getTranslations("settings");
  const related = await getTranslations("relatedSettings");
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
    const asked = first((await searchParams).part);
    const part = GENERAL_PARTS.find((name) => name === asked) ?? "company";
    const tg = await getTranslations("generalSettingsParts");
    const holidayResponse = await supabase.rpc("workspace_read_holidays", { p_org: orgId });
    const holidays = holidayRows.safeParse(holidayResponse.error ? null : holidayResponse.data);
    const [{ data: org }, { data: settings, error: settingsError }] = await Promise.all([
      supabase
        .from("organizations")
        .select(
          "name, industry, contact_name, contact_email, contact_phone, website, city, address, tax_registration_number, timezone, currency, default_locale, branding, owner_user_id",
        )
        .eq("id", orgId)
        .single(),
      supabase.rpc("workspace_read_configuration", { p_org: orgId }),
    ]);
    const businessProfile = await supabase.rpc("read_workspace_business_profile_revision", { p_org: orgId });
    const privateBusinessProfile = businessProfileSnapshot.safeParse(
      businessProfile.error ? null : businessProfile.data,
    );
    const canTransferOwner = writable && ctx.role.is_superuser && org?.owner_user_id === ctx.userId;
    const summary = canTransferOwner ? await getAccessSummary() : null;
    const ownerOptions =
      canTransferOwner && summary?.aal === "aal2"
        ? await supabase.rpc("workspace_owner_transfer_options", { p_org: orgId })
        : null;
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
        <LinkTabs
          active={part}
          tabs={GENERAL_PARTS.map((name) => ({
            key: name,
            label: tg(name),
            href: "/app/settings/general" + (name === "company" ? "" : "?part=" + name),
          }))}
        />
        {part === "company" ? (
          <section aria-label={tg("company")} className="space-y-4">
            <Card>
              <CardHeader title={t("logo")} />
              <CardBody>
                <LogoUploader logoUrl={logoUrl} disabled={!writable} />
                <div className="mt-4 border-t border-border pt-4">
                  <DescriptionList
                    columns={1}
                    items={[
                      {
                        label: t("organizationId"),
                        value: <bdi className="break-all tabular-nums">{orgId}</bdi>,
                      },
                    ]}
                  />
                </div>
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
          </section>
        ) : null}
        {part === "legal" ? (
          <section aria-label={tg("legal")} className="space-y-4">
            <WorkspaceBusinessProfile
              data={privateBusinessProfile.success ? privateBusinessProfile.data : null}
              writable={writable}
            />
          </section>
        ) : null}
        {part === "formats" ? (
          <section aria-label={tg("formats")} className="space-y-4">
            <DisplayFormatsForm initial={workspaceFormats(ctx.settings)} disabled={!writable} />
          </section>
        ) : null}
        {part === "hours" || part === "quotations" ? (
          <section aria-label={tg(part)} className="space-y-4">
            {settingsError || !settings ? (
              <Alert tone="danger">{(await getTranslations("workspaceBusinessHours"))("loadError")}</Alert>
            ) : (
              <OrganizationSettingsForm
                key={part}
                part={part}
                disabled={!writable}
                timezone={tz}
                businessDays={
                  Array.isArray(bh.days)
                    ? bh.days.filter(
                        (day): day is number =>
                          typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= 6,
                      )
                    : [0, 1, 2, 3, 4]
                }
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
            )}
            {part === "hours" ? (
              <WorkspaceHolidays
                rows={holidays.success ? holidays.data : null}
                writable={writable && canWrite(ctx, "settings.manage")}
              />
            ) : null}
          </section>
        ) : null}
        {part === "design" ? (
          <section aria-label={tg("design")} className="space-y-4">
            <DiscountApprovalSection organizationId={orgId} writable={writable} />
            <QuotationNumberSection organizationId={orgId} writable={writable} />
            {settings ? (
              <QuotationDesignSettings
                key={JSON.stringify(ctx.settings.quotation_settings?.design ?? null)}
                design={quotationDesign(ctx.settings.quotation_settings?.design)}
                writable={writable && canWrite(ctx, "quotations.manage")}
              />
            ) : null}
            <QuoteTermsSettingsSection
              organizationId={orgId}
              writable={writable && canWrite(ctx, "quotations.manage")}
            />
          </section>
        ) : null}
        {part === "ownership" ? (
          <section aria-label={tg("ownership")} className="space-y-4">
            {canTransferOwner ? (
              <WorkspaceOwnerTransfer
                options={Array.isArray(ownerOptions?.data) ? (ownerOptions.data as OwnerTransferOption[]) : []}
                unavailable={Boolean(ownerOptions?.error)}
                mfaRequired={summary?.aal !== "aal2"}
              />
            ) : null}
            <WorkspaceProfileHistory ctx={ctx} locale={locale} />
          </section>
        ) : null}
      </div>
    );
  } else if (key === "modules") {
    const availability = await supabase.rpc("workspace_module_availability", { p_org: orgId });
    body = (
      <WorkspaceModuleAvailability
        data={availability.error ? null : availability.data}
        locale={locale}
        writable={canWrite(ctx, "settings.manage")}
      />
    );
  } else if (key === "pipelines") {
    const canManage = canWrite(ctx, "pipelines.manage");
    const [pipelines, access] = await Promise.all([
      getAllPipelines(orgId),
      canManage ? readStageAccess(orgId) : Promise.resolve(null),
    ]);
    body = <PipelineEditor pipelines={pipelines} canManage={canManage} access={access} />;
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
        <LeadReasonSettings ctx={ctx} />
        <LeadScoreSettings ctx={ctx} />
        <LeadOwnerCapacitySettings ctx={ctx} />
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
      .select("id, entity, key, label, field_type, is_required, is_active")
      .eq("organization_id", orgId)
      .order("entity")
      .order("sort_order");
    const tf = await getTranslations("customFields");
    const names = await getTranslations("accessNames");
    async function create(values: Record<string, unknown>) {
      "use server";
      return saveCustomField(values);
    }
    body = (
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card>
          <ul className="divide-y divide-border">
            {(fields ?? []).length === 0 ? <li className="px-5 py-10 text-center text-sm text-muted">—</li> : null}
            {(fields ?? []).map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-5 py-3">
                <Badge>{entityName(names, f.entity)}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {f.label} {f.is_required ? <span className="text-danger">*</span> : null}
                  </p>
                  <p className="font-mono text-xs text-muted">
                    {f.key} ·{" "}
                    {tf.has(`types.${f.field_type}`) ? tf(`types.${f.field_type}` as "types.text") : f.field_type}
                  </p>
                </div>
                <CustomFieldToggle
                  id={f.id}
                  name={f.label}
                  active={f.is_active}
                  disabled={!canWrite(ctx, "customization.manage")}
                />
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
                    options: ["lead", "contact", "company", "deal", "product"].map((e) => ({
                      value: e,
                      label: entityName(names, e),
                    })),
                  },
                  {
                    name: "field_type",
                    label: tf("fieldType"),
                    type: "select",
                    required: true,
                    options: (
                      [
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
                      ] as const
                    ).map((e) => ({ value: e, label: tf(`types.${e}`) })),
                  },
                  { name: "label", label: tf("label"), required: true },
                  { name: "label_ar", label: tf("labelAr") },
                  { name: "key", label: tf("key"), required: true, hint: tf("keyHint") },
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
  } else if (key === "record-layouts") {
    const query = await searchParams;
    body = <RecordLayoutSettings ctx={ctx} locale={locale} entity={first(query.entity)} role={first(query.role)} />;
  } else if (key === "subscription") {
    const sub = ctx.subscription;
    const billing = await getTranslations("workspaceInvoices");
    const planCopy = await getTranslations("workspaceSubscriptionDetails");
    const historyPage = subscriptionHistoryPage(await searchParams);
    const cycle = workspaceBillingCycle(sub?.billing_cycle);
    const [{ data: invoices }, historyResult] = await Promise.all([
      supabase
        .from("billing_invoices")
        .select("id, invoice_number, status, total, balance_due, currency, due_date")
        .eq("organization_id", orgId)
        .neq("status", "draft")
        .not("issued_at", "is", null)
        .order("issue_date", { ascending: false })
        .limit(20),
      supabase
        .from("subscription_history")
        .select("id,event,to_status,created_at", { count: "exact" })
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(historyPage.from, historyPage.to),
    ]);
    body = (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <WorkspaceSeatSummary orgId={orgId} locale={locale} scope="workspace" />
        </div>
        <div className="lg:col-span-2">
          <WorkspaceLicenseRequestPanel
            target={orgId}
            locale={locale}
            scope="workspace"
            canManage={canWrite(ctx, "settings.manage")}
          />
        </div>
        {ctx.role.is_superuser && sub ? (
          <div className="lg:col-span-2">
            <WorkspaceRestrictedSeatSummary orgId={orgId} locale={locale} timezone={tz} />
            <RestrictedCapacityInquiryPanel
              organization={orgId}
              locale={locale}
              canManage={canWrite(ctx, "settings.manage")}
            />
            <PackageChangePanel organization={orgId} locale={locale} canManage={canWrite(ctx, "settings.manage")} />
          </div>
        ) : null}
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
                { label: planCopy("cycle"), value: cycle ? planCopy(cycle) : planCopy("unavailable") },
                { label: t("renewal"), value: formatDate(sub?.current_period_end, locale, tz) },
                { label: t("trialEnds"), value: formatDate(sub?.trial_ends_at, locale, tz) },
                { label: planCopy("graceEnds"), value: formatDate(sub?.grace_ends_at, locale, tz) },
                {
                  label: ta("userLimit"),
                  value: sub?.user_limit ? `${sub.seats_used} / ${sub.user_limit}` : String(sub?.seats_used ?? "—"),
                },
              ]}
            />
            <WorkspaceStorageQuota ctx={ctx} locale={locale} />
          </CardBody>
        </Card>
        <WorkspaceSubscriptionHistory
          raw={historyResult.error ? null : { total: historyResult.count, rows: historyResult.data }}
          page={historyPage.page}
          baseHref="/app/settings/subscription"
          locale={locale}
          timezone={tz}
        />
        <Card className="lg:col-span-2">
          <CardHeader
            title={billing("title")}
            actions={
              <Link href="/app/billing" className={buttonClass("outline", "sm")}>
                {billing("viewAll")}
              </Link>
            }
          />
          <ul className="divide-y divide-border">
            {(invoices ?? []).length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted">—</li> : null}
            {(invoices ?? []).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="font-mono text-xs">{i.invoice_number}</span>
                <StatusBadge status={i.status} label={ta(`invoiceStatus.${i.status}` as "invoiceStatus.paid")} />
                <span className="tabular">{formatCurrency(i.total, i.currency, locale)}</span>
                <span className="text-xs text-muted">
                  {ta("dueDate")} {formatDate(i.due_date, locale)}
                </span>
                <InvoiceDesignPicker
                  size="sm"
                  href={`/api/invoices/${i.id}/pdf?workspace=1&locale=${locale}`}
                  label="PDF"
                  number={i.invoice_number}
                />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else if (key === "support-access") {
    const history = supportGrantHistoryCopy(locale);
    const cutoff = new Date().toISOString();
    const [{ data: grants, error: grantsError }, names] = await Promise.all([
      supabase
        .from("support_access_grants")
        .select("id, reason, module_scope, duration_hours, status, expires_at, created_at, requested_by")
        .eq("organization_id", orgId)
        .or("status.eq.pending,and(status.eq.approved,expires_at.gt." + cutoff + ")")
        .order("created_at", { ascending: false }),
      memberNameMap(orgId),
    ]);
    body = (
      <div className="space-y-4">
        <Alert>{t("supportAccessIntro")}</Alert>
        <Link href="/app/security/support-history" className={buttonClass("outline", "sm")}>
          {history.title}
        </Link>
        <Card>
          <ul className="divide-y divide-border">
            {grantsError ? (
              <li role="alert" className="px-5 py-4 text-sm text-muted">
                {history.error}
              </li>
            ) : (grants ?? []).length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-muted">{history.currentEmpty}</li>
            ) : null}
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
                <StatusBadge
                  status={g.status}
                  label={g.status === "approved" ? history.status.approved : history.status.pending}
                />
                {writable ? <SupportGrantActions id={g.id} status={g.status} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  } else if (key === "integrations") {
    body = <IntegrationDirectory ctx={ctx} locale={locale} />;
  } else if (key === "audit") {
    const auditParams = await searchParams;
    const signIns = auditParams.view === "sign-ins" && canSeeEmployeeSignIns(ctx);
    const signInCopy = await getTranslations("employeeSignIns");
    body = (
      <div className="min-w-0 space-y-4">
        {canSeeEmployeeSignIns(ctx) ? (
          <LinkTabs
            active={signIns ? "sign-ins" : "changes"}
            tabs={[
              { key: "changes", label: signInCopy("changes"), href: "/app/settings/audit" },
              { key: "sign-ins", label: signInCopy("title"), href: "/app/settings/audit?view=sign-ins" },
            ]}
          />
        ) : null}
        {signIns ? (
          <EmployeeSignIns ctx={ctx} locale={locale} params={auditParams} />
        ) : (
          <WorkspaceAuditViewer ctx={ctx} locale={locale} params={auditParams} />
        )}
      </div>
    );
  } else if (key === "data") {
    body = <WorkspaceDataManagement ctx={ctx} locale={locale} />;
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t(visible.find((item) => item.key === key)?.labelKey ?? visible[0]!.labelKey)}
      />
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[13rem_minmax(0,60rem)]">
        <nav
          aria-label={t("title")}
          className="flex gap-1 overflow-x-auto max-lg:border-b max-lg:border-border max-lg:pb-2 lg:sticky lg:top-[calc(var(--topbar-height)+1rem)] lg:flex-col"
        >
          {SETTINGS_GROUPS.map(({ key: group, sections }) => {
            const items = visible.filter((s) => (sections as readonly string[]).includes(s.key));
            return items.length ? (
              <div key={group} className="flex shrink-0 gap-1 lg:flex-col lg:gap-0.5">
                <p className="hidden px-3 pt-3 pb-1 text-xs font-semibold text-muted lg:block">
                  {t(`groups.${group}`)}
                </p>
                {items.map((s) => (
                  <Link
                    key={s.key}
                    href={`/app/settings/${s.key}`}
                    aria-current={s.key === key ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 shrink-0 items-center rounded-md px-3 text-sm whitespace-nowrap transition-colors duration-150 max-lg:min-h-10",
                      s.key === key
                        ? "bg-surface-sunken font-semibold text-foreground"
                        : "text-muted hover:bg-surface-muted hover:text-foreground",
                    )}
                  >
                    {t(s.labelKey)}
                  </Link>
                ))}
              </div>
            ) : null;
          })}
        </nav>
        <div className="min-w-0 space-y-5">
          {body}
          <nav aria-labelledby="related-settings" className="rounded-xl border border-border bg-surface p-4">
            <h2 id="related-settings" className="mb-3 text-sm font-semibold">
              {related("title")}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {relatedSettings(ctx).map((href) => {
                const name = href.slice("/app/".length) as "security";
                return (
                  <li key={href} className="text-sm">
                    <Link href={href} className="font-medium text-primary hover:underline">
                      {related(`${name}.title`)}
                    </Link>
                    <p className="text-xs text-muted">{related(`${name}.body`)}</p>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>
    </>
  );
}

async function DiscountApprovalSection({ organizationId, writable }: { organizationId: string; writable: boolean }) {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_discount_approval_threshold", { p_org: organizationId });
  if (error || !data || typeof data !== "object" || !("threshold" in data)) return null;
  const threshold = typeof data.threshold === "string" ? data.threshold : null;
  return <DiscountApprovalSettings threshold={threshold} writable={writable} />;
}

async function QuotationNumberSection({ organizationId, writable }: { organizationId: string; writable: boolean }) {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_quotation_numbering", { p_org: organizationId, p_operation: "read" });
  const numbering = quotationNumbering.safeParse(error ? null : data);
  return numbering.success ? (
    <QuotationNumberSettings key={JSON.stringify(numbering.data)} value={numbering.data} writable={writable} />
  ) : null;
}

async function QuoteTermsSettingsSection({ organizationId, writable }: { organizationId: string; writable: boolean }) {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_quote_terms_templates", { p_org: organizationId });
  const templates = quoteTermsTemplate.array().max(10).safeParse(data);
  return !error && templates.success ? (
    <QuoteTermsTemplateSettings templates={templates.data} writable={writable} />
  ) : null;
}
