import { RecordPager } from "@/components/shared/record-pager";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { linkedComposeHref } from "@/features/communication/linked-compose-model";
import { LeadScorePanel } from "@/features/leads/lead-score-panel";
import { LeadBranchPanel } from "@/features/leads/lead-branch-panel";
import { LeadTagsPanel } from "@/features/leads/lead-tags-panel";
import { LeadTemperaturePanel } from "@/features/leads/temperature-panel";
import { WorkspaceRecordFavorite } from "@/components/shared/workspace-record-favorite";
import { LeadAssignmentPreview } from "@/features/leads/assignment-preview";
import { assignmentPoolOptions } from "@/features/leads/assignment-pool-model";
import { LeadRecycleControl } from "@/features/leads/recycle-control";
import { getLeadReasonOptions } from "@/features/leads/qualification-settings";
import { formatCustomFieldValue } from "@/lib/validation/custom-fields";
import { DirectoryArchiveDetail, loadDirectoryArchiveState } from "@/features/contacts/contact-archive-view";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { OptimusCommercialScreen } from "@/features/platform/optimus-commercial-ui";
import { AlertTriangle, Mail, MessageCircle, Phone } from "lucide-react";
import { enterableStages } from "@/features/deals/stage-access-model";
import { closedStages } from "@/features/deals/stage-access-read";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { Badge, StatusBadge, toneOf } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Alert } from "@/components/ui/feedback";
import { RecordQuickBar } from "@/components/shared/record-quick-bar";
import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import { arrangeDetails } from "@/features/customization/record-layout-model";
import { loadRecordLayout } from "@/features/customization/record-layout-read";
import {
  companyOptions,
  contactOptions,
  getCampaigns,
  getCustomFields,
  getLeadSources,
  getLeadStatuses,
  getPipelines,
  localizedName,
  memberNameMap,
} from "@/features/crm/lookups";
import { LeadActions, LeadStatusSelect } from "@/features/leads/detail-actions";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RecordSectionLinks } from "@/components/shared/record-section-links";
import { RecordSummary } from "@/features/records/record-summary";
import { recordMetaItems } from "@/features/records/record-meta";
import { formatCurrency, formatDateTime, whatsappLink } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("leads") };
}

export default async function LeadDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("leads.read");
  if (needsSafeDirectory(ctx))
    return (
      <WorkspaceSafeDirectory
        ctx={ctx}
        entity="leads"
        leadArchive={await loadDirectoryArchiveState(ctx, "leads", id)}
        id={id}
        related={
          <>
            <LeadBranchPanel ctx={ctx} id={id} />
            <LeadScorePanel ctx={ctx} id={id} />
            <LeadTagsPanel ctx={ctx} id={id} />
          </>
        }
      />
    );
  const t = await getTranslations("leads");
  const tc = await getTranslations("common");
  const tp = await getTranslations("priority");
  const sectionNames = await getTranslations("recordSections");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!lead) notFound();

  const orgId = ctx.organization.id;
  const [statuses, sources, campaigns, names, panels, duplicates, conversion, customDefs] = await Promise.all([
    getLeadStatuses(orgId),
    getLeadSources(orgId),
    getCampaigns(orgId),
    memberNameMap(orgId),
    loadRecordPanels(ctx, "leads", "lead_id", id),
    supabase
      .from("duplicate_candidates")
      .select("id", { count: "exact", head: true })
      .eq("record_id", id)
      .eq("status", "pending"),
    supabase.from("lead_conversions").select("contact_id, deal_id, company_id").eq("lead_id", id).maybeSingle(),
    getCustomFields(orgId, "lead"),
  ]);
  void recordRecentlyViewed("lead", id);

  const status = statuses.find((s) => s.id === lead.status_id);
  const isConverted = Boolean(lead.converted_at);
  const canEdit =
    !lead.archived_at && canWrite(ctx, "leads.update") && canActOnRecord(ctx, "leads.update", lead.owner_id, true);
  const visible = (field: string) => fieldAccess(ctx, "lead", field) !== "hidden";
  const qualification = await getTranslations("qualification");
  const mayDisqualify = fieldAccess(ctx, "lead", "disqualified_reason") === "edit";
  const reasonOptions =
    canEdit && !isConverted && !lead.archived_at && mayDisqualify ? await getLeadReasonOptions(orgId, locale) : [];
  const needsConvertData = !lead.archived_at && canWrite(ctx, "leads.convert") && !isConverted;
  const [contacts, companies, pipelines] = needsConvertData
    ? await Promise.all([
        contactOptions(orgId),
        companyOptions(orgId),
        Promise.all([getPipelines(orgId), closedStages(orgId)]).then(([rows, closed]) =>
          rows.map((row) => ({ ...row, stages: enterableStages(row.stages, closed) })),
        ),
      ])
    : [[], [], []];
  const canPreviewAssignment =
    canWrite(ctx, "leads.assign") && visible("owner_id") && !isConverted && !lead.archived_at;
  const [poolTeams, poolDepartments] =
    canPreviewAssignment && ctx.role.is_superuser
      ? await Promise.all([
          supabase.from("teams").select("id, name, archived_at").eq("organization_id", orgId).order("name"),
          supabase.rpc("workspace_departments", { p_org: orgId }),
        ])
      : [null, null];
  const pools = poolTeams
    ? assignmentPoolOptions(
        poolTeams.error ? null : poolTeams.data,
        poolDepartments?.error ? null : poolDepartments?.data,
      )
    : null;
  const whatsappNumber = visible("whatsapp") ? (lead.whatsapp ?? (visible("phone") ? lead.phone : null)) : null;
  const wa = lead.archived_at ? null : whatsappLink(whatsappNumber);

  return (
    <OptimusCommercialScreen>
      <PageHeader
        breadcrumbs={[{ label: tn("leads"), href: "/app/leads" }, { label: lead.full_name }]}
        title={lead.full_name}
        description={[lead.job_title, lead.company_name].filter(Boolean).join(" · ") || undefined}
        meta={
          <>
            {status ? <Badge tone={toneOf(status.color)}>{localizedName(status, locale)}</Badge> : null}
            <StatusBadge status={lead.priority} label={tp(lead.priority)} />

            {lead.disqualified_reason && visible("disqualified_reason") ? (
              <p className="text-xs text-muted">
                {qualification("lastReason")}: <bdi>{lead.disqualified_reason}</bdi>
              </p>
            ) : null}
          </>
        }
        actions={
          <>
            <RecordPager
              table="leads"
              id={id}
              scope={recordColumnScope("leads", ctx.organization.id, ctx.userId)}
              canDuplicate={canWrite(ctx, "leads.create")}
            />
            <WorkspaceRecordFavorite kind="lead" id={id} />{" "}
            {canEdit &&
            !isConverted &&
            !lead.archived_at &&
            status?.category === "unqualified" &&
            fieldAccess(ctx, "lead", "status_id") === "edit" &&
            fieldAccess(ctx, "lead", "status") === "edit" ? (
              <LeadRecycleControl
                key={lead.status_id}
                org={orgId}
                id={id}
                current={lead.status_id}
                options={statuses
                  .filter((s) => s.is_active && s.category === "open")
                  .map((s) => ({ value: s.id, label: localizedName(s, locale) }))}
                defaultId={statuses.find((s) => s.is_active && s.is_default && s.category === "open")?.id}
              />
            ) : null}
            <DirectoryArchiveDetail
              ctx={ctx}
              directory="leads"
              id={id}
              state={await loadDirectoryArchiveState(ctx, "leads", id)}
            />
            <LeadActions
              leadId={id}
              name={lead.full_name}
              canEdit={canWrite(ctx, "leads.update") && canActOnRecord(ctx, "leads.update", lead.owner_id, true)}
              canDelete={!lead.archived_at && canWrite(ctx, "leads.delete")}
              canConvert={!lead.archived_at && canWrite(ctx, "leads.convert")}
              converted={isConverted}
              archived={Boolean(lead.archived_at)}
              contacts={contacts}
              companies={companies}
              pipelines={pipelines.map((p) => ({ id: p.id, name: p.name, stages: p.stages }))}
              defaults={{
                companyName: lead.company_name,
                value: visible("estimated_value") ? lead.estimated_value : null,
              }}
              currency={lead.currency}
            />
          </>
        }
      />

      <RecordSummary
        table="leads"
        id={id}
        name={lead.full_name}
        owner={visible("owner_id") ? (lead.owner_id ? (names.get(lead.owner_id) ?? "—") : null) : undefined}
        canEdit={canEdit && !lead.archived_at}
        items={[
          ...(visible("score") ? [{ label: t("score"), value: `${lead.score}/100` }] : []),
          ...(visible("estimated_value")
            ? [{ label: t("estimatedValue"), value: formatCurrency(lead.estimated_value, lead.currency, locale) }]
            : []),
          ...(visible("next_follow_up_at")
            ? [
                {
                  label: t("nextFollowUp"),
                  value: formatDateTime(lead.next_follow_up_at, locale, ctx.organization.timezone),
                },
              ]
            : []),
        ]}
      />
      <RecordSectionLinks show={["overview", "activities", "timeline", "details", "attachments"]} />
      <div className="space-y-4 empty:hidden">
        {duplicates.count ? (
          <Alert
            tone="warning"
            action={
              <Link href="/app/leads/duplicates" className="text-sm font-medium text-primary hover:underline">
                {t("duplicates")}
              </Link>
            }
          >
            <AlertTriangle className="sr-only" />
            {t("duplicateWarning", { count: duplicates.count })}
          </Alert>
        ) : null}
        {isConverted && conversion.data ? (
          <Alert tone="success" title={t("converted")}>
            <Link href={`/app/contacts/${conversion.data.contact_id}`} className="text-primary hover:underline">
              {t("convertedTo")}
            </Link>
            {conversion.data.deal_id ? (
              <>
                {" · "}
                <Link href={`/app/deals/${conversion.data.deal_id}`} className="text-primary hover:underline">
                  {tn("deals")}
                </Link>
              </>
            ) : null}
          </Alert>
        ) : null}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Card id="record-overview" className="scroll-mt-20">
            <CardHeader
              title={tc("overview")}
              actions={
                !isConverted ? (
                  <LeadStatusSelect
                    leadId={id}
                    statusId={lead.status_id}
                    disabled={!canEdit || Boolean(lead.archived_at)}
                    unqualifiedIds={statuses.filter((s) => s.category === "unqualified").map((s) => s.id)}
                    reasons={reasonOptions}
                    options={statuses
                      .filter((s) => s.is_active && s.category !== "converted")
                      .map((s) => ({
                        value: s.id,
                        label: localizedName(s, locale),
                        disabled: s.category === "unqualified" && !mayDisqualify,
                      }))}
                  />
                ) : undefined
              }
            />
            <CardBody>
              <DescriptionList
                items={arrangeDetails(
                  [
                    visible("email") && {
                      field: "email",
                      label: tc("email"),
                      value:
                        lead.email && lead.archived_at ? (
                          lead.email
                        ) : lead.email ? (
                          <a
                            href={`mailto:${lead.email}`}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                            dir="ltr"
                          >
                            <Mail className="size-3.5" />
                            {lead.email}
                          </a>
                        ) : null,
                    },
                    visible("phone") && {
                      field: "phone",
                      label: tc("phone"),
                      value:
                        lead.phone && lead.archived_at ? (
                          lead.phone
                        ) : lead.phone ? (
                          <a
                            href={`tel:${lead.phone}`}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                            dir="ltr"
                          >
                            <Phone className="size-3.5" />
                            {lead.phone}
                          </a>
                        ) : null,
                    },
                    visible("whatsapp") && {
                      field: "whatsapp",
                      label: tc("whatsapp"),
                      value: wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-success hover:underline"
                          dir="ltr"
                        >
                          <MessageCircle className="size-3.5" />
                          {whatsappNumber}
                          {lead.whatsapp ? null : (
                            <span className="text-xs text-muted">({t("whatsappFromPhone")})</span>
                          )}
                        </a>
                      ) : null,
                    },
                    { field: "company_name", label: t("companyName"), value: lead.company_name },
                    {
                      field: "website",
                      label: tc("website"),
                      value: lead.website ? (
                        <a
                          href={lead.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline"
                        >
                          {lead.website}
                        </a>
                      ) : null,
                    },
                    {
                      field: "city",
                      label: `${tc("city")} / ${tc("country")}`,
                      value: [lead.city, lead.country].filter(Boolean).join(", ") || null,
                    },
                    visible("description") && {
                      field: "description",
                      label: tc("description"),
                      value: lead.description ? <span className="whitespace-pre-wrap">{lead.description}</span> : null,
                    },
                    ...customDefs.map((d) => ({
                      label: locale === "ar" && d.label_ar ? d.label_ar : d.label,
                      field: "custom_fields." + d.key,
                      value: formatCustomFieldValue((lead.custom_fields as Record<string, unknown>)?.[d.key], locale),
                    })),
                  ].filter(Boolean) as { field?: string; label: string; value: React.ReactNode }[],
                  await loadRecordLayout(ctx.organization.id, "lead"),
                )}
              />
            </CardBody>
          </Card>
          <ActivitiesPanel
            activities={panels.activities}
            link={{ lead_id: id }}
            timezone={ctx.organization.timezone}
            canCreate={!lead.archived_at && canWrite(ctx, "activities.create")}
            allowStatusChanges={!lead.archived_at}
            whatsappHref={wa}
            composeEmailHref={linkedComposeHref(ctx, "lead", id, !lead.archived_at, Boolean(lead.email))}
          />
          <NotesCard
            workspaceId={ctx.organization.id}
            timezone={ctx.organization.timezone}
            names={panels.names}
            notes={panels.notes}
            entity="lead"
            entityId={id}
            canWrite={ctx.accessLevel === "write"}
          >
            <Timeline entries={panels.timeline} names={panels.names} timezone={ctx.organization.timezone} />
          </NotesCard>
        </div>
        <aside className="space-y-4">
          <Card id="record-details" className="scroll-mt-20">
            <CardHeader title={tc("details")} />
            <CardBody>
              <DescriptionList
                columns={1}
                items={
                  [
                    {
                      label: t("source"),
                      value: lead.source_id
                        ? localizedName(sources.find((s) => s.id === lead.source_id) ?? { name: "—" }, locale)
                        : null,
                    },
                    { label: t("campaign"), value: campaigns.find((c) => c.id === lead.campaign_id)?.name ?? null },
                    ...recordMetaItems(lead, {
                      visible,
                      names,
                      label: tc,
                      locale,
                      timezone: ctx.organization.timezone,
                    }),
                    lead.qualified_at && {
                      label: t("qualify"),
                      value: formatDateTime(lead.qualified_at, locale, ctx.organization.timezone),
                    },
                    Object.keys(lead.utm ?? {}).length > 0 && {
                      label: t("utm"),
                      value: (
                        <code className="text-xs" dir="ltr">
                          {Object.entries(lead.utm)
                            .map(([k, v]) => `${k}=${v}`)
                            .join(" · ")}
                        </code>
                      ),
                    },
                  ].filter(Boolean) as { label: string; value: React.ReactNode }[]
                }
              />
            </CardBody>
          </Card>
          {canPreviewAssignment ? (
            <LeadAssignmentPreview
              id={id}
              org={orgId}
              allowRoundRobin={ctx.role.is_superuser}
              pools={pools?.options}
              poolsIncomplete={pools?.incomplete}
            />
          ) : null}
          <LeadTagsPanel ctx={ctx} id={id} />
          <AttachmentsPanel
            workspaceId={ctx.organization.id}
            entity="lead"
            entityId={id}
            attachments={panels.attachments}
            canUpload={canEdit}
          />
          <Disclosure label={sectionNames("more")} className="rounded-xl border border-border bg-surface p-2">
            <div className="space-y-4">
              <LeadTemperaturePanel ctx={ctx} id={id} />
              <LeadScorePanel ctx={ctx} id={id} />
              <LeadBranchPanel ctx={ctx} id={id} />
            </div>
          </Disclosure>
        </aside>
      </div>
      <RecordQuickBar
        phone={!lead.archived_at && visible("phone") ? lead.phone : null}
        canNote={!lead.archived_at && ctx.accessLevel === "write" && Boolean(panels.notes?.editable)}
        canPlan={!lead.archived_at && canWrite(ctx, "activities.create")}
      />
    </OptimusCommercialScreen>
  );
}
