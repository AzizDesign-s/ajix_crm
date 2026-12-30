import { loadRecordCopy, recordCopyDefaults } from "@/features/records/record-copy";
import { Alert } from "@/components/ui/feedback";
import { WorkspaceSafeCreate } from "@/features/crm/workspace-safe-create";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { saveContact } from "@/features/contacts/actions";
import { contactFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";

export async function generateMetadata() {
  const t = await getTranslations("contacts");
  return { title: t("new") };
}

export default async function NewContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const ctx = await requirePermission("contacts.create", { write: true });
  const copy = await loadRecordCopy(ctx, "contacts", first(query.copy));
  const companyId = first(query.company) ?? (copy.values.company_id as string | null | undefined) ?? undefined;
  if (needsSafeDirectory(ctx))
    return (
      <>
        {companyId ? (
          <Alert tone="warning">{(await getTranslations("companyArchive"))("unavailablePrefill")}</Alert>
        ) : null}
        <WorkspaceSafeCreate ctx={ctx} entity="contacts" locale={locale} />
      </>
    );
  const t = await getTranslations("contacts");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await contactFormSections(ctx, locale, true, companyId, false);
  const activeCompany = sections
    .flatMap((s) => s.fields)
    .find((f) => f.name === "company_id")
    ?.options?.some((o) => o.value === companyId)
    ? companyId
    : null;
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveContact(values);
  }
  return (
    <div>
      <WorkspaceDirectoryFrame
        mode="form"
        buddy
        title={t("new")}
        breadcrumbs={[{ label: tn("contacts"), href: "/app/contacts" }, { label: t("new") }]}
      >
        {companyId && !activeCompany ? (
          <Alert tone="warning">{(await getTranslations("companyArchive"))("unavailablePrefill")}</Alert>
        ) : null}
        {copy.state === "missing" ? (
          <Alert tone="warning">{(await getTranslations("recordPager"))("copyMissing")}</Alert>
        ) : null}
        {copy.state === "ready" ? <Alert>{(await getTranslations("recordPager"))("copyNote")}</Alert> : null}
        <RecordForm
          schema="contact"
          sections={sections}
          defaultValues={{
            owner_id: ctx.userId,
            company_id: activeCompany ?? "",
            ...recordCopyDefaults(sections, copy.values),
          }}
          action={create}
          submitLabel={tc("create")}
          allowCreateAnother
          draftKey={copy.state === "ready" ? undefined : `${ctx.organization.id}:${ctx.userId}:contacts`}
          redirectTo="/app/contacts/:id"
          cancelHref="/app/contacts"
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
