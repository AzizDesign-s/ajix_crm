import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { saveCompany } from "@/features/contacts/actions";
import { companyFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";
import { redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function EditCompanyPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("companies.update", { write: true });
  const t = await getTranslations("companies");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: company } = await supabase
    .from("companies")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!company) notFound();
  const sections = await companyFormSections(ctx, locale);
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveCompany(values, id);
  }
  const address = ((company.addresses as { line1?: string; city?: string; country?: string }[]) ?? [])[0] ?? {};
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        kind="companies"
        mode="form"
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
            ...company,
            address: address.line1 ?? "",
            city: address.city ?? "",
            country: address.country ?? "",
          })}
          action={update}
          submitLabel={tc("saveChanges")}
          redirectTo={`/app/companies/${id}`}
          cancelHref={`/app/companies/${id}`}
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
