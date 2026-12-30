import { RecordPager } from "@/components/shared/record-pager";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { dealAgeRequestTime } from "@/features/deals/deal-age-clock";
import { formatCustomFieldValue } from "@/lib/validation/custom-fields";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { OptimusCommercialScreen } from "@/features/platform/optimus-commercial-ui";
import { Banknote, CalendarClock, FilePlus2, Gauge, Hourglass } from "lucide-react";
import { closedStages } from "@/features/deals/stage-access-read";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordHeaderActions } from "@/components/shared/record-header-actions";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import { arrangeDetails } from "@/features/customization/record-layout-model";
import { loadRecordLayout } from "@/features/customization/record-layout-read";
import { getCustomFields, getAllPipelines, localizedName, memberNameMap } from "@/features/crm/lookups";
import { DealProducts, DealStageControl } from "@/features/deals/components";
import { DealCompetitorPanel } from "@/features/deals/deal-competitor-panel";
import { openDealAgeDays } from "@/features/deals/deal-age-model";
import { DealStageHistory } from "@/features/deals/deal-stage-history";
import { relatedQuotationTotal } from "@/features/deals/related-quotation-total";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { RelatedSalesInvoices } from "@/features/sales-invoices/related";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RecordSectionLinks } from "@/components/shared/record-section-links";
import { RecordSummary } from "@/features/records/record-summary";
import { recordMetaItems } from "@/features/records/record-meta";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("deals") };
}

export default async function DealDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("deals.read");
  if (needsSafeDirectory(ctx))
    return (
      <WorkspaceSafeDirectory
        ctx={ctx}
        entity="deals"
        id={id}
        related={
          <>
            <DealCompetitorPanel ctx={ctx} id={id} />
            <DealStageHistory ctx={ctx} id={id} locale={locale} />
          </>
        }
      />
    );
  const t = await getTranslations("deals");
  const tc = await getTranslations("common");
  const companyArchive = await getTranslations("companyArchive");
  const tn = await getTranslations("nav");
  const tq = await getTranslations("quotations");
  const tr = await getTranslations("relatedWorkspaceRecords");
  const supabase = await createClient();
  const { data: deal } = await supabase
    .from("deals")
    .select("*, contacts(id, full_name, email), companies(id,name,archived_at)")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!deal) notFound();
  const orgId = ctx.organization.id;
  const [pipelines, names, panels, lines, quotes, products, fav, customDefs] = await Promise.all([
    getAllPipelines(orgId),
    memberNameMap(orgId),
    loadRecordPanels(ctx, "deals", "deal_id", id),
    supabase
      .from("deal_products")
      .select("id, name, quantity, unit_price, discount_percent, tax_rate, line_total")
      .eq("deal_id", id)
      .order("created_at"),
    hasModule(ctx, "quotations")
      ? supabase
          .from("quotations")
          .select(
            "id, quote_number, title, internal_status, customer_status, currency, quotation_versions!quotations_current_version_fk(total)",
          )
          .eq("deal_id", id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    hasModule(ctx, "products")
      ? supabase
          .from("products")
          .select("id, name, unit_price, currency, tax_rate")
          .eq("organization_id", orgId)
          .eq("status", "active")
          .is("deleted_at", null)
          .order("name")
          .limit(300)
      : Promise.resolve({ data: [] }),
    supabase.rpc("workspace_record_bookmarks", {
      p_org: ctx.organization.id,
      p_operation: "status",
      p_kind: "deal",
      p_id: id,
    }),
    getCustomFields(orgId, "deal"),
  ]);
  void recordRecentlyViewed("deal", id);
  const pipeline = pipelines.find((p) => p.id === deal.pipeline_id);
  const stage = pipeline?.stages.find((s) => s.id === deal.stage_id);
  const contact = deal.contacts as unknown as { id: string; full_name: string; email: string | null } | null;
  const company = deal.companies as unknown as { id: string; name: string; archived_at: string | null } | null;
  const canEdit = canWrite(ctx, "deals.update") && canActOnRecord(ctx, "deals.update", deal.owner_id, true);
  const probability = deal.probability ?? stage?.probability ?? 0;
  const visible = (f: string) => fieldAccess(ctx, "deal", f) !== "hidden";

  const age =
    visible("created_at") && visible("status")
      ? openDealAgeDays(deal.status, deal.created_at, dealAgeRequestTime())
      : null;

  // Reopening returns a closed deal to the open stage it was closed from.
  const closedFrom =
    deal.status === "open"
      ? null
      : (
          await supabase
            .from("deal_stage_history")
            .select("from_stage_id")
            .eq("organization_id", orgId)
            .eq("deal_id", id)
            .eq("from_status", "open")
            .neq("to_status", "open")
            .order("changed_at", { ascending: false })
            .limit(1)
            .maybeSingle()
        ).data?.from_stage_id;

  return (
    <OptimusCommercialScreen>
      <PageHeader
        stack
        breadcrumbs={[{ label: tn("deals"), href: "/app/deals" }, { label: deal.name }]}
        title={deal.name}
        description={[company?.name, pipeline?.name].filter(Boolean).join(" · ") || undefined}
        meta={<StatusBadge status={deal.status} label={t(deal.status as "open")} />}
        actions={
          <>
            {hasModule(ctx, "quotations") && canWrite(ctx, "quotations.create") ? (
              <Link href={`/app/quotations/new?deal=${id}`} className={buttonClass("outline")}>
                <FilePlus2 />
                {tq("new")}
              </Link>
            ) : null}
            <RecordPager
              table="deals"
              id={id}
              scope={recordColumnScope("deals", ctx.organization.id, ctx.userId)}
              canDuplicate={canWrite(ctx, "deals.create")}
            />
            <RecordHeaderActions
              entity="deal"
              id={id}
              editHref={`/app/deals/${id}/edit`}
              canEdit={canEdit}
              canDelete={canWrite(ctx, "deals.delete")}
              favorite={Boolean(fav.data)}
            />
          </>
        }
      />
      {deal.status === "lost" ? (
        <Alert tone="danger" className="mb-4" title={`${t("lostReason")}: ${deal.lost_reason}`}>
          {deal.lost_reason_notes}
        </Alert>
      ) : null}
      <RecordSummary
        table="deals"
        id={id}
        name={deal.name}
        owner={visible("owner_id") ? (deal.owner_id ? (names.get(deal.owner_id) ?? "—") : null) : undefined}
        canEdit={canEdit}
      />
      <RecordSectionLinks show={["overview", "activities", "timeline", "details", "attachments"]} />
      <div id="record-overview" className="mb-4 grid scroll-mt-20 grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {visible("value") ? (
          <StatCard
            color="money"
            icon={<Banknote />}
            label={tc("value")}
            value={formatCurrency(deal.value, deal.currency, locale)}
          />
        ) : null}
        {visible("probability") ? (
          <StatCard
            color="progress"
            icon={<Gauge />}
            label={t("probability")}
            value={`${probability}%`}
            hint={
              visible("value")
                ? `${t("weighted")}: ${formatCurrency((Number(deal.value) * probability) / 100, deal.currency, locale)}`
                : undefined
            }
          />
        ) : null}
        <StatCard
          color="time"
          icon={<CalendarClock />}
          label={t("expectedClose")}
          value={formatDate(deal.expected_close_date, locale)}
        />
        {age !== null ? (
          <StatCard
            color="time"
            icon={<Hourglass />}
            label={t("ageDays")}
            value={new Intl.NumberFormat(locale).format(age)}
            hint={t("ageHint")}
          />
        ) : null}
      </div>
      <Card className="mb-4">
        <CardHeader title={t("stage")} description={stage ? localizedName(stage, locale) : undefined} />
        <CardBody>
          <DealStageControl
            dealId={id}
            status={deal.status}
            stageId={deal.stage_id}
            stages={(pipeline?.stages ?? []).map((s) => ({ ...s, name: localizedName(s, locale) }))}
            closedFrom={closedFrom}
            closed={canEdit && ctx.accessLevel === "write" ? await closedStages(orgId) : []}
            canEdit={canEdit && ctx.accessLevel === "write"}
            deal={
              fieldAccess(ctx, "deal", "value") === "edit"
                ? { name: deal.name, value: deal.value, currency: deal.currency }
                : undefined
            }
          />
        </CardBody>
      </Card>
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {hasModule(ctx, "products") ? (
            <DealProducts
              dealId={id}
              lines={lines.data ?? []}
              currency={deal.currency}
              canEdit={canEdit}
              products={(products.data ?? []).map(
                (p: { id: string; name: string; unit_price: number; currency: string; tax_rate: number }) => ({
                  value: p.id,
                  label: p.name,
                  price: Number(p.unit_price),
                  currency: p.currency,
                  tax: Number(p.tax_rate),
                }),
              )}
            />
          ) : null}
          <DealCompetitorPanel ctx={ctx} id={id} />
          <DealStageHistory ctx={ctx} id={id} locale={locale} />
          <ActivitiesPanel
            activities={panels.activities}
            link={{ deal_id: id, contact_id: contact?.id }}
            timezone={ctx.organization.timezone}
            canCreate={canWrite(ctx, "activities.create")}
          />
          <NotesCard
            workspaceId={ctx.organization.id}
            timezone={ctx.organization.timezone}
            names={panels.names}
            notes={panels.notes}
            entity="deal"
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
                items={arrangeDetails(
                  [
                    {
                      field: "contact_id",
                      label: t("contact"),
                      value: contact ? (
                        <Link href={`/app/contacts/${contact.id}`} className="text-primary hover:underline">
                          {contact.full_name}
                        </Link>
                      ) : null,
                    },
                    {
                      field: "company_id",
                      label: tc("company"),
                      value: company ? (
                        <Link href={`/app/companies/${company.id}`} className="text-primary hover:underline">
                          {company.name}
                          {company.archived_at ? (
                            <span className="ms-1 text-xs text-muted">({companyArchive("archived")})</span>
                          ) : null}
                        </Link>
                      ) : null,
                    },
                    {
                      field: "owner_id",
                      label: tc("owner"),
                      value: visible("owner_id") && deal.owner_id ? names.get(deal.owner_id) : null,
                    },
                    deal.lead_id && {
                      label: tn("leads"),
                      value: (
                        <Link href={`/app/leads/${deal.lead_id}`} className="text-primary hover:underline">
                          {tc("view")}
                        </Link>
                      ),
                    },
                    ...recordMetaItems(deal, {
                      visible,
                      names,
                      label: tc,
                      locale,
                      timezone: ctx.organization.timezone,
                    }),
                    deal.won_at && {
                      label: t("won"),
                      value: formatDateTime(deal.won_at, locale, ctx.organization.timezone),
                    },
                    deal.lost_at && {
                      label: t("lost"),
                      value: formatDateTime(deal.lost_at, locale, ctx.organization.timezone),
                    },
                    { field: "description", label: tc("description"), value: deal.description },
                    ...customDefs.map((d) => ({
                      field: "custom_fields." + d.key,
                      label: locale === "ar" && d.label_ar ? d.label_ar : d.label,
                      value: formatCustomFieldValue((deal.custom_fields as Record<string, unknown>)?.[d.key], locale),
                    })),
                  ].filter(Boolean) as { field?: string; label: string; value: React.ReactNode }[],
                  await loadRecordLayout(ctx.organization.id, "deal"),
                )}
              />
            </CardBody>
          </Card>
          {hasModule(ctx, "quotations") ? (
            <Card>
              <CardHeader title={tn("quotations")} />
              <ul className="divide-y divide-border">
                {(quotes.data ?? []).length === 0 ? (
                  <li className="px-5 py-4 text-sm text-muted">{tr("empty")}</li>
                ) : null}
                {(
                  (quotes.data ?? []) as unknown as {
                    id: string;
                    quote_number: string;
                    internal_status: string;
                    customer_status: string;
                    currency: string;
                    quotation_versions: { total: number | string | null } | null;
                  }[]
                ).map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <Link href={`/app/quotations/${q.id}`} className="truncate text-sm hover:text-primary">
                      {q.quote_number}
                    </Link>
                    <span className="flex items-center gap-2 text-xs">
                      <StatusBadge
                        status={q.internal_status}
                        label={tq(`internal.${q.internal_status}` as "internal.draft")}
                      />
                      <span className="tabular">
                        {relatedQuotationTotal(q.quotation_versions?.total, q.currency, locale)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <RelatedSalesInvoices ctx={ctx} by="deal" id={id} locale={locale} />
          <AttachmentsPanel
            workspaceId={ctx.organization.id}
            entity="deal"
            entityId={id}
            attachments={panels.attachments}
            canUpload={canEdit}
          />
        </aside>
      </div>
    </OptimusCommercialScreen>
  );
}
