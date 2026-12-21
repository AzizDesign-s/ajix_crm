import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { saveCompany } from "@/features/contacts/actions";
import { companyFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";

export default async function NewCompanyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await requirePermission("companies.create", { write: true });
  const t = await getTranslations("companies");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await companyFormSections(ctx, locale);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveCompany(values);
  }
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        kind="companies"
        mode="form"
        title={t("new")}
        breadcrumbs={[{ label: tn("companies"), href: "/app/companies" }, { label: t("new") }]}
      >
        <RecordForm
          schema="company"
          sections={sections}
          defaultValues={{ owner_id: ctx.userId, country: "United Arab Emirates" }}
          action={create}
          submitLabel={tc("create")}
          redirectTo="/app/companies/:id"
          cancelHref="/app/companies"
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
