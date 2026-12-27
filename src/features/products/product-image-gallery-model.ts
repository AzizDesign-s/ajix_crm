import { workspaceDocumentPreviewType } from "@/features/records/workspace-document-preview-model";

export const productImageGalleryLimit = 12;
export type ProductImageAttachment = { id: string; file_name: string; mime_type: string; size_bytes: number };

/** Receives only the current product's already-authorized, active attachment rows. */
export function productImageGallery(rows: readonly ProductImageAttachment[]) {
  const images = rows.filter((row) => workspaceDocumentPreviewType(row.mime_type, row.size_bytes));
  return { images: images.slice(0, productImageGalleryLimit), more: images.length > productImageGalleryLimit };
}
