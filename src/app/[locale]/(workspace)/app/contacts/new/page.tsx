import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { saveContact } from "@/features/contacts/actions";
import { contactFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";

export default async function NewContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const companyId = first((await searchParams).company);
  const ctx = await requirePermission("contacts.create", { write: true });
  const t = await getTranslations("contacts");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await contactFormSections(ctx, locale);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveContact(values);
  }
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        kind="contacts"
        mode="form"
        title={t("new")}
        breadcrumbs={[{ label: tn("contacts"), href: "/app/contacts" }, { label: t("new") }]}
      >
        <RecordForm
          schema="contact"
          sections={sections}
          defaultValues={{ owner_id: ctx.userId, company_id: companyId ?? "" }}
          action={create}
          submitLabel={tc("create")}
          redirectTo="/app/contacts/:id"
          cancelHref="/app/contacts"
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
