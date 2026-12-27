"use client";

import Image from "next/image";
import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";

export function WorkspaceDocumentPreview({ id, name }: { id: string; name: string }) {
  const t = useTranslations("workspaceDocuments");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  return (
    <Modal
      open={open}
      onOpenChange={(value) => {
        if (value) setStatus("loading");
        setOpen(value);
      }}
      size="lg"
      title={<bdi>{name}</bdi>}
      description={t("imagePreview")}
      trigger={
        <Button type="button" size="sm" variant="outline" aria-label={t("previewNamed", { name })}>
          <Eye aria-hidden="true" />
          {t("preview")}
        </Button>
      }
    >
      {open ? (
        <div className="space-y-2">
          {status === "loading" ? (
            <p role="status" className="text-sm text-muted">
              {t("previewLoading")}
            </p>
          ) : null}
          {status === "unavailable" ? (
            <p role="alert" className="text-sm">
              {t("previewError")}
            </p>
          ) : (
            <Image
              unoptimized
              loading="eager"
              src={`/api/documents/${id}/preview`}
              alt={name}
              width={960}
              height={720}
              className={
                status === "ready" ? "mx-auto h-auto max-h-[65dvh] w-auto max-w-full object-contain" : "sr-only"
              }
              onLoad={() => setStatus("ready")}
              onError={() => setStatus("unavailable")}
            />
          )}
        </div>
      ) : null}
    </Modal>
  );
}
