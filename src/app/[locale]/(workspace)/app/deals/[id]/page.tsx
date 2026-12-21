import {
  OptimusCommercialHeader as PageHeader,
  OptimusCommercialScreen,
} from "@/features/platform/optimus-commercial-ui";
import { FilePlus2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordHeaderActions } from "@/components/shared/record-header-actions";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { getCustomFields, getPipelines, localizedName, memberNameMap } from "@/features/crm/lookups";
import { DealProducts, DealStageControl } from "@/features/deals/components";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export default async function DealDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("deals.read");
  const t = await getTranslations("deals");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const tq = await getTranslations("quotations");
  const supabase = await createClient();
  const { data: deal } = await supabase
    .from("deals")
    .select("*, contacts(id, full_name, email), companies(id, name)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!deal) notFound();
  const orgId = ctx.organization.id;
  const [pipelines, names, panels, lines, quotes, products, fav, customDefs] = await Promise.all([
    getPipelines(orgId),
    memberNameMap(orgId),
    loadRecordPanels(orgId, "deals", "deal_id", id),
    supabase
      .from("deal_products")
      .select("id, name, quantity, unit_price, discount_percent, tax_rate, line_total")
      .eq("deal_id", id)
      .order("created_at"),
    hasModule(ctx, "quotations")
      ? supabase
          .from("quotations")
          .select(
            "id, quote_number, title, internal_status, customer_status, quotation_versions!quotations_current_version_fk(total)",
          )
          .eq("deal_id", id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    hasModule(ctx, "products")
      ? supabase
          .from("products")
          .select("id, name, unit_price, tax_rate")
          .eq("organization_id", orgId)
          .eq("status", "active")
          .is("deleted_at", null)
          .order("name")
          .limit(300)
      : Promise.resolve({ data: [] }),
    supabase
      .from("favorites")
      .select("entity_id")
      .eq("user_id", ctx.userId)
      .eq("entity_type", "deal")
      .eq("entity_id", id)
      .maybeSingle(),
    getCustomFields(orgId, "deal"),
  ]);
  void recordRecentlyViewed("deal", id, deal.name);
  const pipeline = pipelines.find((p) => p.id === deal.pipeline_id);
  const stage = pipeline?.stages.find((s) => s.id === deal.stage_id);
  const contact = deal.contacts as unknown as { id: string; full_name: string; email: string | null } | null;
  const company = deal.companies as unknown as { id: string; name: string } | null;
  const canEdit = canWrite(ctx, "deals.update") && canActOnRecord(ctx, "deals.update", deal.owner_id, true);
  const probability = deal.probability ?? stage?.probability ?? 0;
  const visible = (f: string) => fieldAccess(ctx, "deal", f) !== "hidden";

  return (
    <OptimusCommercialScreen>
      <PageHeader
        area="analytics"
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
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {visible("value") ? (
          <StatCard label={tc("value")} value={formatCurrency(deal.value, deal.currency, locale)} />
        ) : null}
        <StatCard
          label={t("probability")}
          value={`${probability}%`}
          hint={
            visible("value")
              ? `${t("weighted")}: ${formatCurrency((Number(deal.value) * probability) / 100, deal.currency, locale)}`
              : undefined
          }
        />
        <StatCard label={t("expectedClose")} value={formatDate(deal.expected_close_date, locale)} />
      </div>
      <Card className="mb-4">
        <CardHeader title={t("stage")} description={stage ? localizedName(stage, locale) : undefined} />
        <CardBody>
          <DealStageControl
            dealId={id}
            status={deal.status}
            stageId={deal.stage_id}
            stages={pipeline?.stages ?? []}
            canEdit={canEdit && ctx.accessLevel === "write"}
          />
        </CardBody>
      </Card>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {hasModule(ctx, "products") ? (
            <DealProducts
              dealId={id}
              lines={lines.data ?? []}
              currency={deal.currency}
              canEdit={canEdit}
              products={(products.data ?? []).map(
                (p: { id: string; name: string; unit_price: number; tax_rate: number }) => ({
                  value: p.id,
                  label: p.name,
                  price: Number(p.unit_price),
                  tax: Number(p.tax_rate),
                }),
              )}
            />
          ) : null}
          <ActivitiesPanel
            activities={panels.activities}
            link={{ deal_id: id, contact_id: contact?.id }}
            timezone={ctx.organization.timezone}
            canCreate={canWrite(ctx, "activities.create")}
          />
          <NotesCard entity="deal" entityId={id} canWrite={ctx.accessLevel === "write"}>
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
                    {
                      label: t("contact"),
                      value: contact ? (
                        <Link href={`/app/contacts/${contact.id}`} className="text-primary hover:underline">
                          {contact.full_name}
                        </Link>
                      ) : null,
                    },
                    {
                      label: tc("company"),
                      value: company ? (
                        <Link href={`/app/companies/${company.id}`} className="text-primary hover:underline">
                          {company.name}
                        </Link>
                      ) : null,
                    },
                    { label: tc("owner"), value: deal.owner_id ? names.get(deal.owner_id) : null },
                    deal.lead_id && {
                      label: tn("leads"),
                      value: (
                        <Link href={`/app/leads/${deal.lead_id}`} className="text-primary hover:underline">
                          {tc("view")}
                        </Link>
                      ),
                    },
                    {
                      label: tc("createdAt"),
                      value: formatDateTime(deal.created_at, locale, ctx.organization.timezone),
                    },
                    deal.won_at && {
                      label: t("won"),
                      value: formatDateTime(deal.won_at, locale, ctx.organization.timezone),
                    },
                    deal.lost_at && {
                      label: t("lost"),
                      value: formatDateTime(deal.lost_at, locale, ctx.organization.timezone),
                    },
                    { label: tc("description"), value: deal.description },
                    ...customDefs.map((d) => ({
                      label: locale === "ar" && d.label_ar ? d.label_ar : d.label,
                      value: (deal.custom_fields as Record<string, unknown>)?.[d.key] as string | null,
                    })),
                  ].filter(Boolean) as { label: string; value: React.ReactNode }[]
                }
              />
            </CardBody>
          </Card>
          {hasModule(ctx, "quotations") ? (
            <Card>
              <CardHeader title={tn("quotations")} />
              <ul className="divide-y divide-border">
                {(quotes.data ?? []).length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                ) : null}
                {(
                  (quotes.data ?? []) as unknown as {
                    id: string;
                    quote_number: string;
                    internal_status: string;
                    customer_status: string;
                    quotation_versions: { total: number } | null;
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
                        {formatCurrency(q.quotation_versions?.total ?? 0, deal.currency, locale)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <AttachmentsPanel entity="deal" entityId={id} attachments={panels.attachments} canUpload={canEdit} />
        </aside>
      </div>
    </OptimusCommercialScreen>
  );
}
