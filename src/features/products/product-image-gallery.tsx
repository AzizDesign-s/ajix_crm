import "server-only";

import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { WorkspaceRecordRaster } from "@/features/records/workspace-record-raster";
import { WorkspaceDocumentPreview } from "@/features/records/workspace-document-preview";
import { productImageGallery, type ProductImageAttachment } from "./product-image-gallery-model";

export async function ProductImageGallery({ attachments }: { attachments: ProductImageAttachment[] | null }) {
  const t = await getTranslations("productImageGallery");
  const gallery = attachments === null ? null : productImageGallery(attachments);
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} />
      <CardBody className="min-w-0 space-y-3">
        {gallery ? (
          <>
            <p className="text-xs text-muted">{t("hint")}</p>
            {gallery.images.length ? (
              <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
                {gallery.images.map((image) => (
                  <li key={image.id} className="min-w-0 rounded-lg border border-border p-3">
                    <div className="flex min-w-0 flex-wrap items-start gap-3">
                      <WorkspaceRecordRaster id={image.id} alt={image.file_name} />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-sm font-medium [overflow-wrap:anywhere]" dir="auto">
                          {image.file_name}
                        </p>
                        <WorkspaceDocumentPreview id={image.id} name={image.file_name} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("empty")}</p>
            )}
            {gallery.more ? <p className="text-xs text-muted">{t("limited")}</p> : null}
          </>
        ) : (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        )}
      </CardBody>
    </Card>
  );
}
