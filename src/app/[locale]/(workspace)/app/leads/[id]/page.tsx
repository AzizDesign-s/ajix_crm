import {
  OptimusCommercialHeader as PageHeader,
  OptimusCommercialScreen,
} from "@/features/platform/optimus-commercial-ui";
import { AlertTriangle, Mail, MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { Badge, StatusBadge, toneOf } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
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
import { formatCurrency, formatDateTime, whatsappLink } from "@/lib/utils";

export default async function LeadDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("leads.read");
  const t = await getTranslations("leads");
  const tc = await getTranslations("common");
  const tp = await getTranslations("priority");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!lead) notFound();

  const orgId = ctx.organization.id;
  const [statuses, sources, campaigns, names, panels, duplicates, conversion, customDefs] = await Promise.all([
    getLeadStatuses(orgId),
    getLeadSources(orgId),
    getCampaigns(orgId),
    memberNameMap(orgId),
    loadRecordPanels(orgId, "leads", "lead_id", id),
    supabase
      .from("duplicate_candidates")
      .select("id", { count: "exact", head: true })
      .eq("record_id", id)
      .eq("status", "pending"),
    supabase.from("lead_conversions").select("contact_id, deal_id, company_id").eq("lead_id", id).maybeSingle(),
    getCustomFields(orgId, "lead"),
  ]);
  void recordRecentlyViewed("lead", id, lead.full_name);

  const status = statuses.find((s) => s.id === lead.status_id);
  const isConverted = Boolean(lead.converted_at);
  const canEdit = canWrite(ctx, "leads.update") && canActOnRecord(ctx, "leads.update", lead.owner_id, true);
  const visible = (field: string) => fieldAccess(ctx, "lead", field) !== "hidden";
  const needsConvertData = canWrite(ctx, "leads.convert") && !isConverted;
  const [contacts, companies, pipelines] = needsConvertData
    ? await Promise.all([contactOptions(orgId), companyOptions(orgId), getPipelines(orgId)])
    : [[], [], []];
  const wa = whatsappLink(lead.whatsapp ?? lead.phone);

  return (
    <OptimusCommercialScreen>
      <PageHeader
        area="organizations"
        breadcrumbs={[{ label: tn("leads"), href: "/app/leads" }, { label: lead.full_name }]}
        title={lead.full_name}
        description={[lead.job_title, lead.company_name].filter(Boolean).join(" · ") || undefined}
        meta={
          <>
            {status ? <Badge tone={toneOf(status.color)}>{localizedName(status, locale)}</Badge> : null}
            <StatusBadge status={lead.priority} label={tp(lead.priority)} />
            {lead.archived_at ? <Badge>{t("archived")}</Badge> : null}
          </>
        }
        actions={
          <LeadActions
            leadId={id}
            name={lead.full_name}
            canEdit={canEdit}
            canDelete={canWrite(ctx, "leads.delete")}
            canConvert={canWrite(ctx, "leads.convert")}
            converted={isConverted}
            archived={Boolean(lead.archived_at)}
            contacts={contacts}
            companies={companies}
            pipelines={pipelines.map((p) => ({ id: p.id, name: p.name, stages: p.stages }))}
            defaults={{ companyName: lead.company_name, value: lead.estimated_value }}
            currency={lead.currency}
          />
        }
      />

      <div className="space-y-4">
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

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <Card>
            <CardHeader
              title={tc("overview")}
              actions={
                !isConverted ? (
                  <LeadStatusSelect
                    leadId={id}
                    statusId={lead.status_id}
                    disabled={!canEdit}
                    options={statuses
                      .filter((s) => s.is_active && s.category !== "converted")
                      .map((s) => ({ value: s.id, label: localizedName(s, locale) }))}
                  />
                ) : undefined
              }
            />
            <CardBody>
              <DescriptionList
                items={
                  [
                    visible("email") && {
                      label: tc("email"),
                      value: lead.email ? (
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
                      label: tc("phone"),
                      value: lead.phone ? (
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
                          {lead.whatsapp ?? lead.phone}
                        </a>
                      ) : null,
                    },
                    { label: t("companyName"), value: lead.company_name },
                    {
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
                      label: `${tc("city")} / ${tc("country")}`,
                      value: [lead.city, lead.country].filter(Boolean).join(", ") || null,
                    },
                    visible("description") && {
                      label: tc("description"),
                      value: lead.description ? <span className="whitespace-pre-wrap">{lead.description}</span> : null,
                    },
                    ...customDefs.map((d) => ({
                      label: locale === "ar" && d.label_ar ? d.label_ar : d.label,
                      value: (lead.custom_fields as Record<string, unknown>)?.[d.key] as string | null,
                    })),
                  ].filter(Boolean) as { label: string; value: React.ReactNode }[]
                }
              />
            </CardBody>
          </Card>
          <ActivitiesPanel
            activities={panels.activities}
            link={{ lead_id: id }}
            timezone={ctx.organization.timezone}
            canCreate={canWrite(ctx, "activities.create")}
            whatsappHref={wa}
          />
          <NotesCard entity="lead" entityId={id} canWrite={ctx.accessLevel === "write"}>
            <Timeline entries={panels.timeline} names={panels.names} timezone={ctx.organization.timezone} />
          </NotesCard>
        </div>
        <aside className="space-y-4">
          <Card>
            <CardHeader title={tc("details")} />
            <CardBody>
              <DescriptionList
                columns={1}
                items={
                  [
                    { label: tc("owner"), value: lead.owner_id ? names.get(lead.owner_id) : tc("unassigned") },
                    {
                      label: t("source"),
                      value: lead.source_id
                        ? localizedName(sources.find((s) => s.id === lead.source_id) ?? { name: "—" }, locale)
                        : null,
                    },
                    { label: t("campaign"), value: campaigns.find((c) => c.id === lead.campaign_id)?.name ?? null },
                    visible("score") && { label: t("score"), value: <span className="tabular">{lead.score}/100</span> },
                    visible("estimated_value") && {
                      label: t("estimatedValue"),
                      value: formatCurrency(lead.estimated_value, lead.currency, locale),
                    },
                    {
                      label: t("nextFollowUp"),
                      value: formatDateTime(lead.next_follow_up_at, locale, ctx.organization.timezone),
                    },
                    {
                      label: tc("createdAt"),
                      value: formatDateTime(lead.created_at, locale, ctx.organization.timezone),
                    },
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
          <AttachmentsPanel entity="lead" entityId={id} attachments={panels.attachments} canUpload={canEdit} />
        </aside>
      </div>
    </OptimusCommercialScreen>
  );
}
