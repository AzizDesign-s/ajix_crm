"use client";

import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { commercialCopy } from "./commercial-copy";
import { deleteUnusedPackage, setPackageAvailability } from "./package-actions";

export function PackageCatalogActions({
  id,
  available,
  neverPublished,
}: {
  id: string;
  available: boolean;
  neverPublished: boolean;
}) {
  const c = commercialCopy(useLocale());
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const label = available ? c.archive : c.restore;
  return (
    <>
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="sm" disabled={pending}>
            {label}
          </Button>
        }
        title={label}
        body={available ? c.archiveBody : c.restoreBody}
        confirmLabel={label}
        cancelLabel={tc("cancel")}
        onConfirm={() => run(() => setPackageAvailability(id, !available))}
      />
      {neverPublished ? (
        <ConfirmDialog
          trigger={
            <Button variant="danger-outline" size="sm" disabled={pending}>
              {c.deleteDraft}
            </Button>
          }
          title={c.deleteDraft}
          body={c.deleteBody}
          confirmLabel={c.deleteDraft}
          cancelLabel={tc("cancel")}
          destructive
          onConfirm={() => run(() => deleteUnusedPackage(id))}
        />
      ) : null}
    </>
  );
}
