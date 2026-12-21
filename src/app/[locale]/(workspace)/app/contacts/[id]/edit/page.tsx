import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { saveContact } from "@/features/contacts/actions";
import { contactFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";
import { redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function EditContactPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("contacts.update", { write: true });
  const t = await getTranslations("contacts");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: contact } = await supabase
    .from("contacts")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!contact) notFound();
  const sections = await contactFormSections(ctx, locale);
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveContact(values, id);
  }
  const defaults = redactFields(ctx, "contact", {
    ...contact,
    extra_emails: ((contact.emails as string[]) ?? []).join(", "),
    extra_phones: ((contact.phones as string[]) ?? []).join(", "),
  });
  return (
    <div className="mx-auto max-w-4xl">
      <WorkspaceDirectoryFrame
        kind="contacts"
        mode="form"
        title={t("edit")}
        breadcrumbs={[
          { label: tn("contacts"), href: "/app/contacts" },
          { label: contact.full_name, href: `/app/contacts/${id}` },
          { label: tc("edit") },
        ]}
      >
        <RecordForm
          schema="contact"
          sections={sections}
          defaultValues={defaults}
          action={update}
          submitLabel={tc("saveChanges")}
          redirectTo={`/app/contacts/${id}`}
          cancelHref={`/app/contacts/${id}`}
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
