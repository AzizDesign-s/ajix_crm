import { RecordPager } from "@/components/shared/record-pager";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { companyAddressAccess, companyAddressDisplay } from "@/features/contacts/company-addresses-model";
import { DirectoryArchiveDetail, loadDirectoryArchiveState } from "@/features/contacts/contact-archive-view";
import { RelatedWorkspaceRecords } from "@/features/crm/related-workspace-records";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { WorkspaceRecordImage } from "@/features/records/workspace-record-image";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordHeaderActions } from "@/components/shared/record-header-actions";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { arrangeDetails } from "@/features/customization/record-layout-model";
import { loadRecordLayout } from "@/features/customization/record-layout-read";
import { memberNameMap } from "@/features/crm/lookups";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RecordSectionLinks } from "@/components/shared/record-section-links";
import { linkedDealItems, RecordSummary } from "@/features/records/record-summary";
import { recordMetaItems } from "@/features/records/record-meta";
import { formatCurrency } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("companies") };
}

export default async function CompanyDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("companies.read");
  const archiveState = await loadDirectoryArchiveState(ctx, "companies", id);
  if (needsSafeDirectory(ctx))
    return (
      <WorkspaceSafeDirectory
        ctx={ctx}
        entity="companies"
        id={id}
        companyArchive={archiveState}
        related={
          <>
            <WorkspaceRecordImage ctx={ctx} kind="company" id={id} />
            <RelatedWorkspaceRecords
              ctx={ctx}
              parent="companies"
              id={id}
              locale={locale}
              companyArchived={Boolean(archiveState?.archived_at)}
            />
          </>
        }
      />
    );
  const t = await getTranslations("companies");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const { data: company } = await supabase
    .from("companies")
    .select(
      "id,addresses,archived_at,annual_revenue,created_at,updated_at,created_by,updated_by,description,email,industry,legal_name,name,owner_id,phone,segment,size_range,tax_registration_number,website",
    )
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!company) notFound();
  const orgId = ctx.organization.id;
  const [names, panels, fav] = await Promise.all([
    memberNameMap(orgId),
    loadRecordPanels(ctx, "companies", "company_id", id),
    supabase.rpc("workspace_record_bookmarks", {
      p_org: ctx.organization.id,
      p_operation: "status",
      p_kind: "company",
      p_id: id,
    }),
  ]);
  void recordRecentlyViewed("company", id);
  const archived = company.archived_at !== null;
  const canEdit =
    !archived && canWrite(ctx, "companies.update") && canActOnRecord(ctx, "companies.update", company.owner_id, true);
  const visible = (f: string) => fieldAccess(ctx, "company", f) !== "hidden";
  const ta = await getTranslations("workspaceCompanyAddresses");
  const addressAccess = companyAddressAccess(ctx);
  const addresses = addressAccess === "hidden" ? null : companyAddressDisplay(company.addresses);

  return (
    <>
      <WorkspaceDirectoryFrame
        mode="record"
        breadcrumbs={[{ label: tn("companies"), href: "/app/companies" }, { label: company.name }]}
        title={company.name}
        description={[company.industry, company.segment].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <DirectoryArchiveDetail ctx={ctx} directory="companies" id={id} state={archiveState} />
            <RecordPager
              table="companies"
              id={id}
              scope={recordColumnScope("companies", ctx.organization.id, ctx.userId)}
              canDuplicate={canWrite(ctx, "companies.create")}
            />
            <RecordHeaderActions
              entity="company"
              id={id}
              editHref={`/app/companies/${id}/edit`}
              canEdit={canEdit}
              canDelete={!archived && canWrite(ctx, "companies.delete")}
              favorite={Boolean(fav.data)}
            />
          </>
        }
      >
        <RecordSummary
          table="companies"
          id={id}
          name={company.name}
          owner={visible("owner_id") ? (company.owner_id ? (names.get(company.owner_id) ?? "—") : null) : undefined}
          canEdit={canEdit}
          items={await linkedDealItems(ctx, "company_id", id, locale)}
        />
        <RecordSectionLinks show={["overview", "activities", "timeline", "details", "attachments"]} />
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            <Card id="record-overview" className="scroll-mt-20">
              <CardHeader title={tc("overview")} />
              <CardBody>
                <DescriptionList
                  items={arrangeDetails(
                    [
                      { field: "legal_name", label: t("legalName"), value: company.legal_name },
                      {
                        field: "website",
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
                      { field: "email", label: tc("email"), value: company.email },
                      {
                        field: "phone",
                        label: tc("phone"),
                        value: company.phone ? <span dir="ltr">{company.phone}</span> : null,
                      },
                      { field: "size_range", label: t("size"), value: company.size_range },
                      visible("annual_revenue") && {
                        field: "annual_revenue",
                        label: t("annualRevenue"),
                        value: formatCurrency(company.annual_revenue, ctx.organization.currency, locale),
                      },
                      visible("tax_registration_number") && {
                        field: "tax_registration_number",
                        label: t("trn"),
                        value: company.tax_registration_number,
                      },
                      ...(addressAccess === "hidden"
                        ? []
                        : addresses === null
                          ? [{ label: tc("address"), value: ta("unavailable") }]
                          : addresses.map((row) => ({
                              label: row.kind ? ta(row.kind.toLowerCase()) : row.label || ta("other"),
                              value: row.value,
                            }))),
                      { field: "description", label: tc("description"), value: company.description },
                    ].filter(Boolean) as { field?: string; label: string; value: React.ReactNode }[],
                    await loadRecordLayout(ctx.organization.id, "company"),
                  )}
                />
              </CardBody>
            </Card>
            <ActivitiesPanel
              activities={panels.activities}
              link={{ company_id: id }}
              timezone={ctx.organization.timezone}
              canCreate={!archived && canWrite(ctx, "activities.create")}
              allowStatusChanges={!archived}
            />
            <NotesCard
              workspaceId={ctx.organization.id}
              timezone={ctx.organization.timezone}
              names={panels.names}
              notes={panels.notes}
              entity="company"
              entityId={id}
              canWrite={!archived && ctx.accessLevel === "write"}
            >
              <Timeline entries={panels.timeline} names={panels.names} timezone={ctx.organization.timezone} />
            </NotesCard>
          </div>
          <aside className="min-w-0 space-y-4">
            <Card id="record-details" className="scroll-mt-20">
              <CardHeader title={tc("details")} />
              <CardBody>
                <DescriptionList
                  columns={1}
                  items={[
                    {
                      label: tc("owner"),
                      value: visible("owner_id") && company.owner_id ? names.get(company.owner_id) : null,
                    },
                    ...recordMetaItems(company, {
                      visible,
                      names,
                      label: tc,
                      locale,
                      timezone: ctx.organization.timezone,
                    }),
                  ]}
                />
              </CardBody>
            </Card>
            <WorkspaceRecordImage ctx={ctx} kind="company" id={id} />
            <RelatedWorkspaceRecords ctx={ctx} parent="companies" id={id} locale={locale} companyArchived={archived} />
            <AttachmentsPanel
              workspaceId={ctx.organization.id}
              entity="company"
              entityId={id}
              attachments={panels.attachments}
              canUpload={canEdit}
            />
          </aside>
        </div>
      </WorkspaceDirectoryFrame>
    </>
  );
}
