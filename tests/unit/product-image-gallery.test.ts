import { describe, expect, it } from "vitest";
import { productImageGallery, productImageGalleryLimit } from "@/features/products/product-image-gallery-model";
import { documentPreviewMaxBytes } from "@/features/records/workspace-document-preview-model";

const item = (id: string, type = "image/png", size = 500) => ({
  id,
  file_name: id + ".png",
  mime_type: type,
  size_bytes: size,
});

describe("private product image gallery", () => {
  it("only includes bounded supported raster attachments in loaded order", () => {
    const rows = [
      item("jpeg", "image/jpeg"),
      item("svg", "image/svg+xml"),
      item("large", "image/png", documentPreviewMaxBytes + 1),
      item("png"),
      item("empty", "image/png", 0),
      item("pdf", "application/pdf"),
      item("webp", "image/webp"),
    ];
    expect(productImageGallery(rows)).toEqual({ images: [rows[0], rows[3], rows[6]], more: false });
  });
  it("caps displayed thumbnails and truthfully reports additional loaded images", () => {
    const rows = Array.from({ length: productImageGalleryLimit + 1 }, (_, i) => item(String(i)));
    expect(productImageGallery(rows)).toEqual({ images: rows.slice(0, productImageGalleryLimit), more: true });
    expect(productImageGallery([])).toEqual({ images: [], more: false });
  });
});
