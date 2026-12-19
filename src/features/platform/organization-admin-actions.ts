"use server";

import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { organizationContactSchema, organizationId } from "./organization-admin-model";

export async function updateOrganizationContact(id: string, input: unknown) {
  return runAction(async () => {
    await requirePlatformAction("organizations.manage");
    await requirePlatformAction("organizations.read");
    const orgId = parseInput(organizationId, id);
    const fields = parseInput(organizationContactSchema, input);
    const db = await createClient();
    const organization = unwrap(
      await db
        .from("organizations")
        .update({
          name: fields.name,
          industry: fields.industry ?? null,
          contact_name: fields.contact_name ?? null,
          contact_email: fields.contact_email ?? null,
          contact_phone: fields.contact_phone ?? null,
          website: fields.website ?? null,
          city: fields.city ?? null,
          address: fields.address ?? null,
        })
        .eq("id", orgId)
        .select("id")
        .maybeSingle(),
      "updatePlatformOrganizationContact",
    );
    if (!organization) throw new ActionError("The organization is no longer available.", "not_found");
    return { id: orgId };
  }, "Organization updated");
}
