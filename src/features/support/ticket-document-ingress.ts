import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { prepareSupportUpload, privateSupportPath, uploadScope } from "./ticket-document-ingress-model";
const reservation = z.discriminatedUnion("result", [
  z.object({ result: z.literal("reserved"), id: z.uuid() }),
  z.object({ result: z.enum(["unavailable", "quota", "busy"]) }),
]);
const bucketName = "support-documents";
export async function putPrivateSupportDocument(
  scope: z.infer<typeof uploadScope>,
  fileName: string,
  mime: string,
  bytes: Uint8Array<ArrayBuffer>,
) {
  const meta = prepareSupportUpload(fileName, mime, bytes);
  if (!meta) return "invalid" as const;
  const db = await createClient();
  const reserve = await db.rpc("reserve_support_document_upload", {
    p_org: scope.organization,
    p_ticket: scope.ticket,
    p_platform: scope.platform,
    p_visibility: scope.visibility,
    p_name: meta.name,
    p_mime: meta.mime,
    p_size: meta.size,
  });
  const validated = reservation.safeParse(reserve.data);
  if (reserve.error) return reserve.error.code === "42501" ? ("forbidden" as const) : ("unavailable" as const);
  if (!validated.success) return "unavailable" as const;
  if (validated.data.result !== "reserved") return validated.data.result;
  const id = validated.data.id;
  const path = privateSupportPath.parse([scope.organization, scope.ticket, id].join("/").toLowerCase());
  const bucket = createAdminClient().storage.from(bucketName);
  try {
    const uploaded = await bucket.upload(path, bytes, { contentType: meta.mime, upsert: false, cacheControl: "0" });
    if (!uploaded.error) {
      const final = await db.rpc("finalize_support_document_upload", { p_upload: id });
      if (!final.error && final.data === "committed") return "committed" as const;
    }
  } catch {
    // A failed response is ambiguous; never delete until DB confirms reservation release.
  }
  try {
    const cancelled = await db.rpc("release_support_document_upload", { p_upload: id });
    if (!cancelled.error && cancelled.data === "committed") return "committed" as const;
    if (!cancelled.error && cancelled.data === "released") await bucket.remove([path]);
  } catch {
    // Durable release/expiry allows the worker to remove an exact orphan later.
  }
  return "unavailable" as const;
}

export async function cleanupExpiredSupportDocuments(admin: ReturnType<typeof createAdminClient>) {
  const result = await admin.rpc("release_expired_support_document_uploads", { p_limit: 20 });
  const paths = z.array(privateSupportPath).max(20).safeParse(result.data);
  if (result.error || !paths.success) return null;
  if (!paths.data.length) return 0;
  const deletion = await admin.storage.from(bucketName).remove([...new Set(paths.data)]);
  return deletion.error ? null : (deletion.data?.length ?? 0);
}
