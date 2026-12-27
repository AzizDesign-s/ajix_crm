import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { availableDocumentKinds, documentKind, documentParentFilter } from "@/features/records/workspace-documents";
import {
  readWorkspaceDocumentPreview,
  workspaceDocumentPreviewSignature,
  workspaceDocumentPreviewType,
} from "@/features/records/workspace-document-preview-model";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};
const unavailable = () => new Response(null, { status: 404, headers: privateHeaders });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return unavailable();
  try {
    const workspace = await resolveWorkspace();
    if (!workspace.ok) return unavailable();
    const { ctx } = workspace;
    const kinds = availableDocumentKinds(ctx);
    if (!kinds.length) return unavailable();
    const db = await createClient();
    // This is the cookie-bound user client. Both attachment metadata and the
    // private storage object are reauthorized by RLS, never by service role.
    const { data: record, error } = await db
      .from("attachments")
      .select("storage_path,mime_type,size_bytes,lead_id,contact_id,company_id,deal_id,quotation_id,product_id")
      .eq("organization_id", ctx.organization.id)
      .eq("id", id)
      .is("deleted_at", null)
      .or(documentParentFilter(kinds))
      .maybeSingle();
    const kind = record && documentKind(record);
    if (error || !record || !kind || !kinds.includes(kind)) return unavailable();
    const type = workspaceDocumentPreviewType(record.mime_type, record.size_bytes);
    if (!type) return unavailable();
    const object = await db.storage
      .from("crm-files")
      .download(record.storage_path, {}, { cache: "no-store", signal: _request.signal })
      .asStream();
    if (object.error || !object.data) return unavailable();
    const image = await readWorkspaceDocumentPreview(object.data, record.size_bytes);
    if (!image || !workspaceDocumentPreviewSignature(type, image)) return unavailable();
    return new Response(image, {
      headers: {
        ...privateHeaders,
        "Content-Type": type,
        "Content-Disposition": "inline",
        "Content-Length": String(image.byteLength),
      },
    });
  } catch {
    return unavailable();
  }
}
