"use server";
import { integrations } from "@/config/server-env";
import { getWorkspace } from "@/lib/auth/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { documentDownloadGrant, documentDownloadInput, supportDocumentPath } from "./ticket-document-model";
export async function downloadTicketDocument(input: unknown) {
  const parsed = documentDownloadInput.safeParse(input);
  if (!parsed.success || !integrations.serviceRole) return null;
  const p = parsed.data;
  if (!p.platform && (await getWorkspace()).organization.id !== p.organization) return null;
  const db = await createClient();
  const lookup = await db.rpc("authorize_support_ticket_document", {
    p_org: p.organization,
    p_ticket: p.ticket,
    p_document: p.document,
    p_platform: p.platform,
  });
  const grant = documentDownloadGrant.safeParse(lookup.data);
  if (lookup.error || !grant.success || grant.data.path !== supportDocumentPath(p)) return null;
  const signed = await createAdminClient()
    .storage.from("support-documents")
    .createSignedUrl(grant.data.path, 60, { download: grant.data.file_name });
  return signed.error ? null : (signed.data?.signedUrl ?? null);
}
