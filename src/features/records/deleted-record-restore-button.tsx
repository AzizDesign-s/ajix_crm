"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { restoreDeletedRecord } from "./deleted-record-restore-action";
import type { RestorableTable } from "./deleted-records-model";

export function RestoreDeletedRecordButton({
  organizationId,
  table,
  id,
}: {
  organizationId: string;
  table: RestorableTable;
  id: string;
}) {
  const t = useTranslations("directoryRestore");
  const tc = useTranslations("common");
  const { run } = useAction();
  return (
    <ConfirmDialog
      title={t("confirmTitle")}
      body={t(table === "products" ? "confirmProduct" : "confirmRecord")}
      confirmLabel={t("restore")}
      cancelLabel={tc("cancel")}
      trigger={
        <Button size="sm" variant="outline">
          <RotateCcw aria-hidden />
          {t("restore")}
        </Button>
      }
      onConfirm={() => run(() => restoreDeletedRecord(organizationId, table, id))}
    />
  );
}
