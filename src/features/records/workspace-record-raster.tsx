"use client";
import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
export function WorkspaceRecordRaster({ id, alt }: { id: string; alt: string }) {
  const [unavailable, setUnavailable] = useState(false),
    t = useTranslations("recordImage");
  return unavailable ? (
    <p role="status" className="text-sm text-muted">
      {t("imageUnavailable")}
    </p>
  ) : (
    <Image
      unoptimized
      src={"/api/documents/" + id + "/preview"}
      alt={alt}
      width={120}
      height={120}
      className="size-28 rounded-lg border border-border bg-surface object-contain"
      onError={() => setUnavailable(true)}
    />
  );
}
