import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
export const recipientUnavailable = "Recipient unavailable for this job";

/** This worker is service-role: every relationship must be rebound to the queued workspace. */
export async function resolveTemplateContact(
  admin: Pick<Admin, "from">,
  organizationId: string,
  source: "deal" | "quotation",
  sourceId: string,
) {
  const table = source === "deal" ? "deals" : "quotations";
  const parent = await admin
    .from(table)
    .select("contact_id")
    .eq("id", sourceId)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .maybeSingle();
  if (parent.error || typeof parent.data?.contact_id !== "string") throw new Error(recipientUnavailable);
  const id = parent.data.contact_id;
  const contact = await admin
    .from("contacts")
    .select("email,full_name,do_not_contact")
    .eq("id", id)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .eq("do_not_contact", false)
    .maybeSingle();
  if (
    contact.error ||
    contact.data?.do_not_contact !== false ||
    typeof contact.data.email !== "string" ||
    !contact.data.email.trim()
  )
    throw new Error(recipientUnavailable);
  return {
    id,
    email: contact.data.email,
    name: typeof contact.data.full_name === "string" ? contact.data.full_name : null,
  };
}

/** Lead opt-out data is not modelled; never infer consent from a converted contact. */
export async function resolveTemplateLead(admin: Pick<Admin, "from">, organizationId: string, leadId: string) {
  const result = await admin
    .from("leads")
    .select("email,full_name")
    .eq("id", leadId)
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .is("archived_at", null)
    .is("converted_at", null)
    .maybeSingle();
  if (result.error || typeof result.data?.email !== "string" || !result.data.email.trim())
    throw new Error(recipientUnavailable);
  return { email: result.data.email, name: typeof result.data.full_name === "string" ? result.data.full_name : null };
}
