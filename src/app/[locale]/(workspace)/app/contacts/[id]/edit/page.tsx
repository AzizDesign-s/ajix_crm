import { secondaryMethodAccess, secondaryMethodText } from "@/features/contacts/secondary-methods";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { workspaceEditRevision } from "@/features/records/workspace-record-revision";
import { saveContact } from "@/features/contacts/actions";
import { contactFormSections } from "@/features/contacts/form";
import { requirePermission } from "@/lib/auth/workspace";
import { fieldAccess, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("contacts");
  return { title: t("edit") };
}

export default async function EditContactPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("contacts.update", { write: true });
  const t = await getTranslations("contacts");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: contact } = await supabase
    .from("contacts")
    .select(
      "full_name,first_name,last_name,email,phone,whatsapp,job_title,department,company_id,preferred_channel,owner_id,do_not_contact,emails,phones,updated_at",
    )
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .is("archived_at", null)
    .maybeSingle();
  if (!contact) notFound();
  const loadedRevision = workspaceEditRevision.safeParse(contact.updated_at);
  if (!loadedRevision.success) notFound();
  const expectedUpdatedAt = loadedRevision.data;
  const sections = await contactFormSections(
    ctx,
    locale,
    false,
    fieldAccess(ctx, "contact", "company_id") === "hidden" ? null : contact.company_id,
  );
  const methods = {
    extra_emails: secondaryMethodAccess(ctx, "email") === "hidden" ? undefined : secondaryMethodText(contact.emails),
    extra_phones: secondaryMethodAccess(ctx, "phone") === "hidden" ? undefined : secondaryMethodText(contact.phones),
  };
  const defaults = redactFields(ctx, "contact", {
    ...Object.fromEntries(
      Object.entries(contact).filter(([field]) => !["emails", "phones", "updated_at"].includes(field)),
    ),
    ...methods,
  });
  async function update(values: Record<string, unknown>) {
    "use server";
    const payload = { ...values };
    for (const field of ["extra_emails", "extra_phones"] as const) {
      const value = payload[field];
      if (typeof value === "string" && value.trim() === (methods[field] ?? "").trim()) delete payload[field];
    }
    return saveContact(payload, id, expectedUpdatedAt);
  }
  return (
    <div>
      <WorkspaceDirectoryFrame
        mode="form"
        buddy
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
          allowContinue
          redirectTo={`/app/contacts/${id}`}
          cancelHref={`/app/contacts/${id}`}
        />
      </WorkspaceDirectoryFrame>
    </div>
  );
}
