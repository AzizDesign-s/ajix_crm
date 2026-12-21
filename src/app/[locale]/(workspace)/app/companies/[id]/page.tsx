import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordHeaderActions } from "@/components/shared/record-header-actions";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { getCustomFields, memberNameMap } from "@/features/crm/lookups";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime } from "@/lib/utils";

export default async function CompanyDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("companies.read");
  const t = await getTranslations("companies");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const tq = await getTranslations("quotations");
  const supabase = await createClient();
  const { data: company } = await supabase
    .from("companies")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!company) notFound();
  const orgId = ctx.organization.id;
  const [names, panels, contacts, deals, quotes, fav, customDefs] = await Promise.all([
    memberNameMap(orgId),
    loadRecordPanels(orgId, "companies", "company_id", id),
    supabase
      .from("contacts")
      .select("id, full_name, job_title, email")
      .eq("company_id", id)
      .is("deleted_at", null)
      .order("full_name"),
    hasModule(ctx, "deals")
      ? supabase
          .from("deals")
          .select("id, name, status, value, currency")
          .eq("company_id", id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    hasModule(ctx, "quotations")
      ? supabase
          .from("quotations")
          .select("id, quote_number, title, internal_status")
          .eq("company_id", id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from("favorites")
      .select("entity_id")
      .eq("user_id", ctx.userId)
      .eq("entity_type", "company")
      .eq("entity_id", id)
      .maybeSingle(),
    getCustomFields(orgId, "company"),
  ]);
  void recordRecentlyViewed("company", id, company.name);
  const canEdit = canWrite(ctx, "companies.update") && canActOnRecord(ctx, "companies.update", company.owner_id, true);
  const visible = (f: string) => fieldAccess(ctx, "company", f) !== "hidden";
  const address = ((company.addresses as { line1?: string; city?: string; country?: string }[]) ?? [])[0];

  return (
    <>
      <WorkspaceDirectoryFrame
        kind="companies"
        mode="record"
        breadcrumbs={[{ label: tn("companies"), href: "/app/companies" }, { label: company.name }]}
        title={company.name}
        description={[company.industry, company.segment].filter(Boolean).join(" · ") || undefined}
        actions={
          <RecordHeaderActions
            entity="company"
            id={id}
            editHref={`/app/companies/${id}/edit`}
            canEdit={canEdit}
            canDelete={canWrite(ctx, "companies.delete")}
            favorite={Boolean(fav.data)}
          />
        }
      >
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <Card>
              <CardHeader title={tc("overview")} />
              <CardBody>
                <DescriptionList
                  items={
                    [
                      { label: t("legalName"), value: company.legal_name },
                      {
                        label: tc("website"),
                        value: company.website ? (
                          <a
                            className="text-primary hover:underline"
                            href={company.website}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {company.website}
                          </a>
                        ) : null,
                      },
                      { label: tc("email"), value: company.email },
                      { label: tc("phone"), value: company.phone ? <span dir="ltr">{company.phone}</span> : null },
                      { label: t("size"), value: company.size_range },
                      visible("annual_revenue") && {
                        label: t("annualRevenue"),
                        value: formatCurrency(company.annual_revenue, ctx.organization.currency, locale),
                      },
                      visible("tax_registration_number") && { label: t("trn"), value: company.tax_registration_number },
                      {
                        label: tc("address"),
                        value: address
                          ? [address.line1, address.city, address.country].filter(Boolean).join(", ")
                          : null,
                      },
                      { label: tc("description"), value: company.description },
                      ...customDefs.map((d) => ({
                        label: locale === "ar" && d.label_ar ? d.label_ar : d.label,
                        value: (company.custom_fields as Record<string, unknown>)?.[d.key] as string | null,
                      })),
                    ].filter(Boolean) as { label: string; value: React.ReactNode }[]
                  }
                />
              </CardBody>
            </Card>
            <ActivitiesPanel
              activities={panels.activities}
              link={{ company_id: id }}
              timezone={ctx.organization.timezone}
              canCreate={canWrite(ctx, "activities.create")}
            />
            <NotesCard entity="company" entityId={id} canWrite={ctx.accessLevel === "write"}>
              <Timeline entries={panels.timeline} names={panels.names} timezone={ctx.organization.timezone} />
            </NotesCard>
          </div>
          <aside className="space-y-4">
            <Card>
              <CardHeader title={tc("details")} />
              <CardBody>
                <DescriptionList
                  columns={1}
                  items={[
                    { label: tc("owner"), value: company.owner_id ? names.get(company.owner_id) : null },
                    {
                      label: tc("createdAt"),
                      value: formatDateTime(company.created_at, locale, ctx.organization.timezone),
                    },
                  ]}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader
                title={t("contacts")}
                actions={
                  canWrite(ctx, "contacts.create") ? (
                    <Link href={`/app/contacts/new?company=${id}`} className="text-xs text-primary hover:underline">
                      + {tc("add")}
                    </Link>
                  ) : undefined
                }
              />
              <ul className="divide-y divide-border">
                {(contacts.data ?? []).length === 0 ? (
                  <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                ) : null}
                {(contacts.data ?? []).map((c) => (
                  <li key={c.id} className="px-5 py-2.5">
                    <Link href={`/app/contacts/${c.id}`} className="text-sm font-medium hover:text-primary">
                      {c.full_name}
                    </Link>
                    <p className="truncate text-xs text-muted">{[c.job_title, c.email].filter(Boolean).join(" · ")}</p>
                  </li>
                ))}
              </ul>
            </Card>
            {hasModule(ctx, "deals") ? (
              <Card>
                <CardHeader title={tn("deals")} />
                <ul className="divide-y divide-border">
                  {(deals.data ?? []).length === 0 ? (
                    <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                  ) : null}
                  {(deals.data ?? []).map(
                    (d: { id: string; name: string; status: string; value: number; currency: string }) => (
                      <li key={d.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                        <Link href={`/app/deals/${d.id}`} className="truncate text-sm hover:text-primary">
                          {d.name}
                        </Link>
                        <span className="flex shrink-0 items-center gap-2 text-xs">
                          <StatusBadge status={d.status} label={d.status} />
                          <span className="tabular">{formatCurrency(d.value, d.currency, locale)}</span>
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              </Card>
            ) : null}
            {hasModule(ctx, "quotations") ? (
              <Card>
                <CardHeader title={tn("quotations")} />
                <ul className="divide-y divide-border">
                  {(quotes.data ?? []).length === 0 ? (
                    <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                  ) : null}
                  {(quotes.data ?? []).map(
                    (q: { id: string; quote_number: string; title: string; internal_status: string }) => (
                      <li key={q.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                        <Link href={`/app/quotations/${q.id}`} className="truncate text-sm hover:text-primary">
                          {q.quote_number}
                        </Link>
                        <StatusBadge
                          status={q.internal_status}
                          label={tq(`internal.${q.internal_status}` as "internal.draft")}
                        />
                      </li>
                    ),
                  )}
                </ul>
              </Card>
            ) : null}
            <AttachmentsPanel entity="company" entityId={id} attachments={panels.attachments} canUpload={canEdit} />
          </aside>
        </div>
      </WorkspaceDirectoryFrame>
    </>
  );
}
