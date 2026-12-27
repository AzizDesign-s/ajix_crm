import { z } from "zod";

export const documentCategories = [
  "uncategorized",
  "customer_document",
  "proposal",
  "agreement",
  "billing",
  "reference",
  "other",
] as const;
export const documentCategory = z.enum(documentCategories);
const revision = z.number().int().min(0).max(2147483646);
export const documentMetadataQuery = z.strictObject({ workspaceId: z.uuid(), attachmentId: z.uuid() });
export const documentMetadataMutation = documentMetadataQuery.extend({
  category: documentCategory,
  description: z.string().trim().max(500),
  expected: revision,
});
export const documentMetadataProjection = z.strictObject({
  attachmentId: z.uuid(),
  category: documentCategory,
  description: z.string().min(1).max(500).nullable(),
  revision: z.number().int().min(0).max(2147483647),
  editable: z.boolean(),
});
export const documentHistory = z
  .array(
    z.strictObject({ at: z.string(), action: z.enum(["added", "removed", "details"]), actorId: z.uuid().nullable() }),
  )
  .max(60);
export type DocumentHistory = { at: string; action: "added" | "removed" | "details"; actor: string | null }[];
export type DocumentMetadata = z.infer<typeof documentMetadataProjection>;
