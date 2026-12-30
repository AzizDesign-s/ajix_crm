import { WorkspaceRecordFavorite } from "@/components/shared/workspace-record-favorite";
import {
  quotationContentVisible,
  quotationPricingEditable,
  quotationTitleEditable,
  quotationPdfVersion,
  quotationPdfHref,
} from "@/features/quotations/pdf-model";
import { Lock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import { integrations } from "@/config/server-env";
import { memberNameMap } from "@/features/crm/lookups";
import { OptimusCommercialDetail } from "@/features/platform/optimus-commercial-ui";
import { previousQuotationVersion } from "@/features/quotations/version-comparison-model";
import { QuotationVersionComparison } from "@/features/quotations/version-comparison";
import { offerManualQuotationExpiry } from "@/features/quotations/expiry-model";
import { quotationInternalNote, quotationVersionPublicColumns } from "@/features/quotations/internal-note-model";
import { QuotationActions } from "@/features/quotations/detail-actions";
import { RecordSectionLinks } from "@/components/shared/record-section-links";
import { RecordSummary } from "@/features/records/record-summary";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { type SearchParams } from "@/lib/list-params";
import { canActOnRecord, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

export default async function QuotationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("quotations.read");
  if (!quotationContentVisible(ctx)) notFound();
  const t = await getTranslations("quotations");
  const copy = await getTranslations("quotationDocument");
  const responseCopy = await getTranslations("quotationResponseRecording");
  const tc = await getTranslations("common");
  const companyArchive = await getTranslations("companyArchive");
  const tn = await getTranslations("nav");
  const tp = await getTranslations("products");
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select("*, contacts(id, full_name, email), companies(id,name,archived_at), deals(id, name, status)")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!q) notFound();
  const orgId = ctx.organization.id;
  const { data: versions } = await supabase
    .from("quotation_versions")
    .select(quotationVersionPublicColumns)
    .eq("quotation_id", id)
    .eq("organization_id", orgId)
    .order("version_no", { ascending: false });
  const sp = await searchParams;
  const requested = sp.version;
  const selectedId = quotationPdfVersion(
    q.current_version_id,
    Array.isArray(requested) ? requested : requested ? [requested] : [],
  );
  const version = (versions ?? []).find((v) => v.id === selectedId);
  if (!version) notFound();
  const prior = previousQuotationVersion(versions ?? [], version.version_no);
  const comparing = sp.compare === "1";
  const comparisonCopy = await getTranslations("quotationComparison");
  const [{ data: items }, { data: approvals }, { data: responses }, names, panels, noteResult] = await Promise.all([
    supabase
      .from("quotation_items")
      .select("*")
      .eq("organization_id", orgId)
      .eq("version_id", version.id)
      .order("sort_order"),
    supabase
      .from("quotation_approvals")
      .select("*")
      .eq("organization_id", orgId)
      .eq("quotation_id", id)
      .eq("version_id", version.id)
      .order("requested_at", { ascending: false }),
    supabase
      .from("quotation_responses")
      .select("*")
      .eq("organization_id", orgId)
      .eq("quotation_id", id)
      .eq("version_id", version.id)
      .order("created_at", { ascending: false }),
    memberNameMap(orgId),
    loadRecordPanels(ctx, "quotations", "quotation_id", id),
    supabase.rpc("workspace_quotation_internal_note", { p_org: orgId, p_quote: id, p_version: version.id }),
  ]);
  const note = noteResult.error ? null : (quotationInternalNote.safeParse(noteResult.data).data ?? null);
  void recordRecentlyViewed("quotation", id);
  const contact = q.contacts as unknown as { id: string; full_name: string; email: string | null } | null;
  const company = q.companies as unknown as { id: string; name: string; archived_at: string | null } | null;
  const deal = q.deals as unknown as { id: string; name: string; status: string } | null;
  const money = (v: number | string) => formatCurrency(v, q.currency, locale);
  const viewingCurrent = version?.id === q.current_version_id;
  const team =
    ctx.membership.team_id && q.owner_id
      ? await supabase
          .from("organization_memberships")
          .select("user_id")
          .eq("organization_id", orgId)
          .eq("team_id", ctx.membership.team_id)
          .eq("user_id", q.owner_id)
          .maybeSingle()
      : null;
  const sameTeam = Boolean(!team?.error && team?.data);
  const allowed = (p: string) => canWrite(ctx, p) && canActOnRecord(ctx, p, q.owner_id, sameTeam);
  const canUpdate = allowed("quotations.update");
  const pending = approvals?.find((a) => a.decision === "pending");
  const preparers = new Set(
    [q.owner_id, version.created_by, version.submitted_by, pending?.requested_by].filter(Boolean),
  );
  const internalLabel = (status: string) =>
    status === "superseded"
      ? copy("superseded")
      : status === "withdrawn"
        ? copy("withdrawn")
        : t(`internal.${status}` as "internal.draft");
  const tz = ctx.organization.timezone;

  return (
    <>
      <PageHeader
        stack
        breadcrumbs={[{ label: tn("quotations"), href: "/app/quotations" }, { label: q.quote_number }]}
        title={`${q.quote_number} · ${q.title}`}
        meta={
          <>
            <span className="text-xs text-muted">{t("internalStatus")}</span>
            <StatusBadge status={version.status} label={internalLabel(version.status)} />
            {viewingCurrent ? (
              <>
                <span className="text-xs text-muted">{t("customerStatus")}</span>
                <StatusBadge status={q.customer_status} label={t(`customer.${q.customer_status}` as "customer.sent")} />
              </>
            ) : null}
            <span className="text-xs text-muted">{t("version", { version: version?.version_no ?? 1 })}</span>
          </>
        }
        actions={
          <>
            {viewingCurrent ? (
              <QuotationActions
                id={id}
                number={q.quote_number}
                internalStatus={q.internal_status}
                customerStatus={q.customer_status}
                versionId={version.id}
                versionLocked={version.is_locked}
                validityPassed={offerManualQuotationExpiry(version.valid_until, tz)}
                validityKnown={Boolean(version.valid_until)}
                hasRevisionRequest={Boolean(responses?.some((r) => r.event === "revision_requested"))}
                approvalRequired={q.approval_required}
                canUpdate={canUpdate}
                canEditPricing={quotationPricingEditable(ctx)}
                canApprove={allowed("quotations.approve") && Boolean(pending)}
                canSend={allowed("quotations.send")}
                canCreate={
                  canWrite(ctx, "quotations.create") && quotationPricingEditable(ctx) && quotationTitleEditable(ctx)
                }
                isPreparer={preparers.has(ctx.userId)}
                contactEmail={contact?.email ?? null}
                hasLinkedContact={Boolean(q.contact_id)}
                organizationName={ctx.organization.name}
                workspaceId={ctx.organization.id}
                timezone={ctx.organization.timezone}
                emailConfigured={integrations.email && integrations.serviceRole}
              />
            ) : undefined}
            <WorkspaceRecordFavorite kind="quotation" id={id} />
          </>
        }
      />
      <RecordSummary
        id={id}
        name={company?.name ?? contact?.full_name ?? q.quote_number}
        owner={q.owner_id ? (names.get(q.owner_id) ?? "—") : null}
        canEdit={false}
        items={[
          { label: t("grandTotal"), value: money(version.total) },
          { label: t("lineItems"), value: (items ?? []).length },
          { label: t("issueDate"), value: formatDate(version.issue_date, locale) },
          { label: t("validUntil"), value: formatDate(version.valid_until, locale) },
        ]}
      />
      <RecordSectionLinks show={["overview", "activities", "timeline", "details", "attachments"]} />
      {version?.is_locked ? (
        <Alert tone="success" className="mb-4">
          <Lock className="me-1 inline size-3.5" />
          {t("locked")}
        </Alert>
      ) : null}
      {viewingCurrent && q.customer_status === "accepted" ? (
        <Alert
          tone="info"
          className="mb-4"
          title={t("nextStep")}
          action={
            deal ? (
              <Link href={`/app/deals/${deal.id}`} className={buttonClass("primary", "sm")}>
                {t("openDeal")}
              </Link>
            ) : canWrite(ctx, "deals.create") && canUpdate ? (
              <Link href={`/app/deals/new?quotation=${id}`} className={buttonClass("primary", "sm")}>
                {t("createDeal")}
              </Link>
            ) : undefined
          }
        >
          {deal ? t(deal.status === "open" ? "nextStepWin" : "nextStepDone", { deal: deal.name }) : t("nextStepDeal")}
        </Alert>
      ) : null}
      {!viewingCurrent ? (
        <div className="mb-3 flex flex-wrap gap-3">
          {(["en", "ar"] as const).map((language) => (
            <a
              key={"preview-" + language}
              className="text-sm font-medium text-primary hover:underline"
              href={quotationPdfHref(id, version.id, language, true)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("previewPdf")} ({language === "ar" ? "العربية" : "EN"})
            </a>
          ))}
          {(["en", "ar"] as const).map((language) => (
            <a
              key={"download-" + language}
              className="text-sm font-medium text-primary hover:underline"
              href={quotationPdfHref(id, version.id, language)}
            >
              {t("downloadPdf")} ({language === "ar" ? "العربية" : "EN"})
            </a>
          ))}
        </div>
      ) : null}
      {!viewingCurrent ? (
        <Alert
          tone="warning"
          className="mb-4"
          action={
            <Link href={`/app/quotations/${id}`} className="text-sm font-medium text-primary">
              {t("version", { version: q.latest_version_no })}
            </Link>
          }
        >
          {t("versions")}
        </Alert>
      ) : null}

      {prior ? (
        <div className="mb-4 space-y-3">
          <Link
            href={`/app/quotations/${id}?version=${version.id}${comparing ? "" : "&compare=1"}`}
            className="text-sm font-medium text-primary hover:underline"
          >
            {comparisonCopy(comparing ? "hide" : "title")}
          </Link>
          {comparing ? (
            <QuotationVersionComparison
              orgId={orgId}
              quoteId={id}
              currency={q.currency}
              locale={locale}
              prior={prior}
              selected={version}
            />
          ) : null}
        </div>
      ) : null}
      <OptimusCommercialDetail>
        <div className="min-w-0 space-y-4">
          <Card id="record-overview" className="scroll-mt-20">
            <CardHeader title={t("lineItems")} />
            <div className="@container">
              <ul className="divide-y divide-border @min-[34rem]:hidden">
                {(items ?? []).map((i) => (
                  <li key={i.id} className="px-4 py-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 font-medium break-words">
                        <bdi>{i.name}</bdi>
                      </p>
                      <p className="tabular shrink-0 font-semibold">{money(i.line_total)}</p>
                    </div>
                    {i.description ? (
                      <p className="mt-0.5 text-xs text-muted">
                        <bdi>{i.description}</bdi>
                      </p>
                    ) : null}
                    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-13 text-muted">
                      <span className="tabular">
                        {Number(i.quantity)} {i.unit} × {money(i.unit_price)}
                      </span>
                      {Number(i.discount_percent) ? (
                        <span>
                          {t("discount")} {Number(i.discount_percent)}%
                        </span>
                      ) : null}
                      <span>
                        {t("tax")}{" "}
                        {i.tax_category === "standard"
                          ? Number(i.tax_rate) + "%"
                          : tp(`tax.${i.tax_category}` as "tax.exempt")}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
              <table className="hidden w-full text-sm @min-[34rem]:table">
                <thead className="bg-surface-muted/60 text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 text-start font-medium">
                      {t("item")}
                    </th>
                    <th scope="col" className="px-2 py-2 text-end font-medium">
                      {t("quantity")}
                    </th>
                    <th scope="col" className="px-2 py-2 text-end font-medium">
                      {t("unitPrice")}
                    </th>
                    <th scope="col" className="px-2 py-2 text-end font-medium">
                      {t("discount")}
                    </th>
                    <th scope="col" className="px-2 py-2 text-end font-medium">
                      {t("tax")}
                    </th>
                    <th scope="col" className="px-4 py-2 text-end font-medium">
                      {t("lineTotal")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(items ?? []).map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium">
                          <bdi>{i.name}</bdi>
                        </p>
                        {i.description ? (
                          <p className="text-xs text-muted">
                            <bdi>{i.description}</bdi>
                          </p>
                        ) : null}
                      </td>
                      <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">
                        {Number(i.quantity)} {i.unit}
                      </td>
                      <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">{money(i.unit_price)}</td>
                      <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">
                        {Number(i.discount_percent) ? `${Number(i.discount_percent)}%` : "—"}
                      </td>
                      <td className="tabular px-2 py-2.5 text-end whitespace-nowrap">
                        {i.tax_category === "standard"
                          ? `${Number(i.tax_rate)}%`
                          : tp(`tax.${i.tax_category}` as "tax.exempt")}
                      </td>
                      <td className="tabular px-4 py-2.5 text-end font-medium whitespace-nowrap">
                        {money(i.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {version ? (
              <dl className="ms-auto w-full max-w-xs space-y-1.5 border-t border-border p-5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">{t("subtotal")}</dt>
                  <dd className="tabular">{money(version.subtotal)}</dd>
                </div>
                {Number(version.discount_total) ? (
                  <div className="flex justify-between">
                    <dt className="text-muted">{t("discountTotal")}</dt>
                    <dd className="tabular">− {money(version.discount_total)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <dt className="text-muted">{t("taxTotal")}</dt>
                  <dd className="tabular">{money(version.tax_total)}</dd>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                  <dt>{t("grandTotal")}</dt>
                  <dd className="tabular">{money(version.total)}</dd>
                </div>
              </dl>
            ) : null}
          </Card>
          {version?.customer_notes || version?.terms ? (
            <Card>
              <CardBody className="grid gap-6 sm:grid-cols-2">
                <div>
                  <h3 className="mb-1 text-xs font-semibold text-muted">{t("customerNotes")}</h3>
                  <p className="text-sm whitespace-pre-wrap">{version.customer_notes || "—"}</p>
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-semibold text-muted">{t("terms")}</h3>
                  <p className="text-sm whitespace-pre-wrap">{version.terms || "—"}</p>
                </div>
              </CardBody>
            </Card>
          ) : null}
          <ActivitiesPanel
            activities={panels.activities}
            link={{ quotation_id: id, deal_id: deal?.id, contact_id: contact?.id }}
            timezone={tz}
            canCreate={canWrite(ctx, "activities.create")}
          />
          <NotesCard
            workspaceId={ctx.organization.id}
            timezone={ctx.organization.timezone}
            names={panels.names}
            notes={panels.notes}
            entity="quotation"
            entityId={id}
            canWrite={ctx.accessLevel === "write"}
          >
            <Timeline entries={panels.timeline} names={panels.names} timezone={tz} />
          </NotesCard>
        </div>
        <aside className="min-w-0 space-y-4">
          <Card id="record-details" className="scroll-mt-20">
            <CardHeader title={tc("details")} />
            <CardBody>
              <DescriptionList
                columns={1}
                items={
                  [
                    {
                      label: tc("company"),
                      value: company ? (
                        <Link href={`/app/companies/${company.id}`} className="text-primary hover:underline">
                          {company.name}
                          {company.archived_at && fieldAccess(ctx, "quotation", "company_id") !== "hidden" ? (
                            <span className="ms-1 text-xs text-muted">({companyArchive("archived")})</span>
                          ) : null}
                        </Link>
                      ) : null,
                    },
                    {
                      label: tn("contacts"),
                      value: contact ? (
                        <Link href={`/app/contacts/${contact.id}`} className="text-primary hover:underline">
                          {contact.full_name}
                        </Link>
                      ) : null,
                    },
                    {
                      label: tn("deals"),
                      value: deal ? (
                        <Link href={`/app/deals/${deal.id}`} className="text-primary hover:underline">
                          {deal.name}
                        </Link>
                      ) : null,
                    },
                    { label: t("issueDate"), value: formatDate(version?.issue_date, locale) },
                    { label: t("validUntil"), value: formatDate(version?.valid_until, locale) },
                    { label: tc("owner"), value: q.owner_id ? names.get(q.owner_id) : null },
                    version?.approved_by && {
                      label: t("approve"),
                      value: `${names.get(version.approved_by) ?? "—"} · ${formatDateTime(version.approved_at, locale, tz)}`,
                    },
                    note?.note && {
                      label: t("internalNotes"),
                      value: <span className="whitespace-pre-wrap">{note.note}</span>,
                    },
                  ].filter(Boolean) as { label: string; value: React.ReactNode }[]
                }
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("versions")} />
            <ul className="divide-y divide-border">
              {(versions ?? []).map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/app/quotations/${id}?version=${v.id}`}
                    aria-current={v.id === version?.id ? "page" : undefined}
                    className={cn(
                      "flex items-center justify-between gap-2 px-5 py-2.5 text-sm hover:bg-surface-muted/60",
                      v.id === version?.id && "bg-primary-soft/40",
                    )}
                  >
                    <span>{t("version", { version: v.version_no })}</span>
                    <span className="flex items-center gap-2">
                      <StatusBadge
                        status={v.status === "superseded" ? "archived" : v.status}
                        label={v.status === "superseded" ? "—" : t(`internal.${v.status}` as "internal.draft")}
                      />
                      <span className="tabular text-xs">{money(v.total)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title={t("approvalHistory")} />
            <ul className="divide-y divide-border">
              {(approvals ?? []).length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted">—</li> : null}
              {(approvals ?? []).map((a) => (
                <li key={a.id} className="px-5 py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge
                      status={a.decision === "pending" ? "pending_approval" : a.decision}
                      label={a.decision === "pending" ? t("internal.pending_approval") : internalLabel(a.decision)}
                    />
                    <span className="text-xs text-muted">
                      {formatDateTime(a.decided_at ?? a.requested_at, locale, tz)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {names.get(a.requested_by)} → {a.decided_by ? names.get(a.decided_by) : "…"}
                  </p>
                  {a.comment ? <p className="mt-1 text-xs">{a.comment}</p> : null}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title={t("customerHistory")} />
            <ul className="divide-y divide-border">
              {(responses ?? []).length === 0 ? <li className="px-5 py-6 text-center text-sm text-muted">—</li> : null}
              {(responses ?? []).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <span>
                    {r.event === "revision_requested"
                      ? responseCopy("event")
                      : t(`customer.${r.event}` as "customer.sent")}{" "}
                    {r.channel ? <span className="text-xs text-muted">· {r.channel}</span> : null}
                  </span>
                  <span className="text-xs text-muted">{formatDateTime(r.created_at, locale, tz)}</span>
                  {canUpdate && r.event === "revision_requested" && r.notes ? (
                    <p className="w-full text-xs break-words whitespace-pre-wrap">{r.notes}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
          <AttachmentsPanel
            workspaceId={ctx.organization.id}
            entity="quotation"
            entityId={id}
            attachments={panels.attachments}
            canUpload={canUpdate}
          />
        </aside>
      </OptimusCommercialDetail>
    </>
  );
}
