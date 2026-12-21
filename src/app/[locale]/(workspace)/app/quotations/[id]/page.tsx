import { Lock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { DescriptionList } from "@/components/ui/page-header";
import { integrations } from "@/config/server-env";
import { memberNameMap } from "@/features/crm/lookups";
import { OptimusCommercialDetail, OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { QuotationActions } from "@/features/quotations/detail-actions";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { canActOnRecord, canWrite } from "@/lib/permissions";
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
  const t = await getTranslations("quotations");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const tp = await getTranslations("products");
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select("*, contacts(id, full_name, email), companies(id, name), deals(id, name)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!q) notFound();
  const orgId = ctx.organization.id;
  const { data: versions } = await supabase
    .from("quotation_versions")
    .select("*")
    .eq("quotation_id", id)
    .order("version_no", { ascending: false });
  const selectedId = first((await searchParams).version);
  const version =
    (versions ?? []).find((v) => v.id === selectedId) ?? (versions ?? []).find((v) => v.id === q.current_version_id);
  const [{ data: items }, { data: approvals }, { data: responses }, names, panels] = await Promise.all([
    supabase
      .from("quotation_items")
      .select("*")
      .eq("version_id", version?.id ?? "")
      .order("sort_order"),
    supabase.from("quotation_approvals").select("*").eq("quotation_id", id).order("requested_at", { ascending: false }),
    supabase.from("quotation_responses").select("*").eq("quotation_id", id).order("created_at", { ascending: false }),
    memberNameMap(orgId),
    loadRecordPanels(orgId, "quotations", "quotation_id", id),
  ]);
  void recordRecentlyViewed("quotation", id, `${q.quote_number} · ${q.title}`);
  const contact = q.contacts as unknown as { id: string; full_name: string; email: string | null } | null;
  const company = q.companies as unknown as { id: string; name: string } | null;
  const deal = q.deals as unknown as { id: string; name: string } | null;
  const money = (v: number | string) => formatCurrency(v, q.currency, locale);
  const viewingCurrent = version?.id === q.current_version_id;
  const canUpdate = canWrite(ctx, "quotations.update") && canActOnRecord(ctx, "quotations.update", q.owner_id, true);
  const preparers = new Set([q.owner_id, version?.created_by, version?.submitted_by].filter(Boolean));
  const tz = ctx.organization.timezone;

  return (
    <>
      <OptimusCommercialHeader
        area="billing"
        breadcrumbs={[{ label: tn("quotations"), href: "/app/quotations" }, { label: q.quote_number }]}
        title={`${q.quote_number} · ${q.title}`}
        meta={
          <>
            <StatusBadge status={q.internal_status} label={t(`internal.${q.internal_status}` as "internal.draft")} />
            <StatusBadge status={q.customer_status} label={t(`customer.${q.customer_status}` as "customer.sent")} />
            <span className="text-xs text-muted">{t("version", { version: version?.version_no ?? 1 })}</span>
          </>
        }
        actions={
          viewingCurrent ? (
            <QuotationActions
              id={id}
              number={q.quote_number}
              internalStatus={q.internal_status}
              customerStatus={q.customer_status}
              approvalRequired={q.approval_required}
              canUpdate={canUpdate}
              canApprove={canWrite(ctx, "quotations.approve")}
              canSend={canWrite(ctx, "quotations.send")}
              canCreate={canWrite(ctx, "quotations.create")}
              isPreparer={preparers.has(ctx.userId)}
              contactEmail={contact?.email ?? null}
              organizationName={ctx.organization.name}
              emailConfigured={integrations.email}
            />
          ) : undefined
        }
      />
      {version?.is_locked ? (
        <Alert tone="success" className="mb-4">
          <Lock className="me-1 inline size-3.5" />
          {t("locked")}
        </Alert>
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

      <OptimusCommercialDetail>
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t("lineItems")} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-surface-muted/60 text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 text-start font-medium">
                      {t("item")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {t("quantity")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {t("unitPrice")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {t("discount")}
                    </th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">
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
                        <p className="font-medium">{i.name}</p>
                        {i.description ? <p className="text-xs text-muted">{i.description}</p> : null}
                      </td>
                      <td className="tabular px-3 py-2.5 text-end">
                        {Number(i.quantity)} {i.unit}
                      </td>
                      <td className="tabular px-3 py-2.5 text-end">{money(i.unit_price)}</td>
                      <td className="tabular px-3 py-2.5 text-end">
                        {Number(i.discount_percent) ? `${Number(i.discount_percent)}%` : "—"}
                      </td>
                      <td className="tabular px-3 py-2.5 text-end">
                        {i.tax_category === "standard"
                          ? `${Number(i.tax_rate)}%`
                          : tp(`tax.${i.tax_category}` as "tax.exempt")}
                      </td>
                      <td className="tabular px-4 py-2.5 text-end font-medium">{money(i.line_total)}</td>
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
          <NotesCard entity="quotation" entityId={id} canWrite={ctx.accessLevel === "write"}>
            <Timeline entries={panels.timeline} names={panels.names} timezone={tz} />
          </NotesCard>
        </div>
        <aside className="min-w-0 space-y-4">
          <Card>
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
                    version?.internal_notes && {
                      label: t("internalNotes"),
                      value: <span className="whitespace-pre-wrap">{version.internal_notes}</span>,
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
                      label={
                        a.decision === "pending"
                          ? t("internal.pending_approval")
                          : t(`internal.${a.decision}` as "internal.approved")
                      }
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
                <li key={r.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <span>
                    {r.event === "revision_requested"
                      ? t("createRevision")
                      : t(`customer.${r.event}` as "customer.sent")}{" "}
                    {r.channel ? <span className="text-xs text-muted">· {r.channel}</span> : null}
                  </span>
                  <span className="text-xs text-muted">{formatDateTime(r.created_at, locale, tz)}</span>
                </li>
              ))}
            </ul>
          </Card>
          <AttachmentsPanel entity="quotation" entityId={id} attachments={panels.attachments} canUpload={canUpdate} />
        </aside>
      </OptimusCommercialDetail>
    </>
  );
}
