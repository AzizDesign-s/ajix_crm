import { z } from "zod";
export const documentList = z
  .array(
    z.object({
      id: z.uuid(),
      file_name: z.string().min(1).max(180),
      mime_type: z.enum(["application/pdf", "image/png", "image/jpeg", "image/webp"]),
      size_bytes: z.coerce.number().int().min(1).max(10485760),
      visibility: z.enum(["public", "internal"]),
      created_at: z.string(),
    }),
  )
  .max(30);
export const documentDownloadInput = z.object({
  organization: z.uuid(),
  ticket: z.uuid(),
  document: z.uuid(),
  platform: z.boolean(),
});
export const documentDownloadGrant = z.object({ path: z.string(), file_name: z.string().min(1).max(180) });
export function supportDocumentPath(input: z.infer<typeof documentDownloadInput>) {
  return [input.organization, input.ticket, input.document].join("/").toLowerCase();
}
