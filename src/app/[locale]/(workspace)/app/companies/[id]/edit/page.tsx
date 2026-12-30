import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { workspaceEditRevision } from "@/features/records/workspace-record-revision";
import { saveCompany } from "@/features/contacts/actions";
import { companyAddressAccess, companyAddressDefaults } from "@/features/contacts/company-addresses-model";
import { companyFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";
import { redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("companies");
  return { title: t("edit") };
}

export default async function EditCompanyPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("companies.update", { write: true });
  const t = await getTranslations("companies");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: company } = await supabase
    .from("companies")
    .select(
      "name,legal_name,industry,segment,website,email,phone,size_range,annual_revenue,tax_registration_number,addresses,owner_id,description,updated_at",
    )
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .is("archived_at", null)
    .maybeSingle();
  if (!company) notFound();
  const loadedRevision = workspaceEditRevision.safeParse(company.updated_at);
  if (!loadedRevision.success) notFound();
  const expectedUpdatedAt = loadedRevision.data;
  const addressDefaults = companyAddressAccess(ctx) === "hidden" ? null : companyAddressDefaults(company.addresses);
  const sections = await companyFormSections(ctx, locale, false, addressDefaults !== null);
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveCompany(values, id, expectedUpdatedAt);
  }
  const { updated_at: _loadedTimestamp, addresses: _addresses, ...standard } = company;
  return (
    <div>
      <WorkspaceDirectoryFrame
        mode="form"
        buddy
        title={t("edit")}
        breadcrumbs={[
          { label: tn("companies"), href: "/app/companies" },
          { label: company.name, href: `/app/companies/${id}` },
          { label: tc("edit") },
        ]}
      >
        <RecordForm
          schema="company"
          sections={sections}
          defaultValues={redactFields(ctx, "company", {
            ...standard,
            ...(addressDefaults ?? {}),
          })}
          action={update}
          submitLabel={tc("saveChanges")}
          allowContinue
          redirectTo={`/app/companies/${id}`}
          cancelHref={`/app/companies/${id}`}
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
