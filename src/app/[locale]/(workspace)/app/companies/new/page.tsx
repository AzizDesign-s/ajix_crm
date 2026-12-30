import { loadRecordCopy, recordCopyDefaults } from "@/features/records/record-copy";
import { Alert } from "@/components/ui/feedback";
import { first, type SearchParams } from "@/lib/list-params";
import { WorkspaceSafeCreate } from "@/features/crm/workspace-safe-create";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { saveCompany } from "@/features/contacts/actions";
import { companyFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("companies");
  return { title: t("new") };
}

export default async function NewCompanyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const copyId = first((await searchParams).copy);
  const ctx = await requirePermission("companies.create", { write: true });
  if (needsSafeDirectory(ctx)) return <WorkspaceSafeCreate ctx={ctx} entity="companies" locale={locale} />;
  const t = await getTranslations("companies");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await companyFormSections(ctx, locale);
  const copy = await loadRecordCopy(ctx, "companies", copyId);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveCompany(values);
  }
  return (
    <div>
      <WorkspaceDirectoryFrame
        mode="form"
        buddy
        title={t("new")}
        breadcrumbs={[{ label: tn("companies"), href: "/app/companies" }, { label: t("new") }]}
      >
        {copy.state === "missing" ? (
          <Alert tone="warning">{(await getTranslations("recordPager"))("copyMissing")}</Alert>
        ) : null}
        {copy.state === "ready" ? <Alert>{(await getTranslations("recordPager"))("copyNote")}</Alert> : null}
        <RecordForm
          schema="company"
          sections={sections}
          defaultValues={{
            owner_id: ctx.userId,
            country: "United Arab Emirates",
            ...recordCopyDefaults(sections, copy.values),
          }}
          action={create}
          submitLabel={tc("create")}
          allowCreateAnother
          draftKey={copy.state === "ready" ? undefined : `${ctx.organization.id}:${ctx.userId}:companies`}
          redirectTo="/app/companies/:id"
          cancelHref="/app/companies"
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
