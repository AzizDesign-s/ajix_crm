"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getAttachmentUrl } from "./actions";

export function WorkspaceDocumentDownload({ id, name }: { id: string; name: string }) {
  const t = useTranslations("workspaceDocuments");
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      loading={busy}
      aria-label={t("downloadNamed", { name })}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await getAttachmentUrl(id);
          if (result.ok) window.location.assign(result.data);
          else toast.error(t("downloadError"));
        } catch {
          toast.error(t("downloadError"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download />
      {t("download")}
    </Button>
  );
}
