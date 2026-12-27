import { z } from "zod";
export const imageKind = z.enum(["contact", "company"]);
export type ImageKind = z.infer<typeof imageKind>;
export const recordImageKind = {
  contact: { module: "contacts", field: "photo", parent: "contact_id" },
  company: { module: "companies", field: "logo", parent: "company_id" },
} as const;
export const recordImageProjection = z.object({
  attachmentId: z.uuid().nullable(),
  revision: z.int().nonnegative().max(2147483647),
  editable: z.boolean(),
});
export const recordImageChoice = z.object({
  id: z.uuid(),
  file_name: z.string().max(255),
  mime_type: z.string(),
  size_bytes: z.number(),
});
export const recordImageMutation = z.object({
  org: z.uuid(),
  kind: imageKind,
  id: z.uuid(),
  revision: z.int().nonnegative().max(2147483647),
  attachment: z.uuid().nullable(),
});
