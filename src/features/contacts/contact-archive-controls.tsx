"use client";

import { Archive, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { setDirectoryArchive } from "./contact-archive-action";
import { archiveDirectoryLocale, type ArchiveDirectory } from "./contact-archive-model";

export function DirectoryArchiveButton({
  directory,
  organizationId,
  id,
  revision,
  archived,
}: {
  directory: ArchiveDirectory;
  organizationId: string;
  id: string;
  revision: string;
  archived: boolean;
}) {
  const t = useTranslations(archiveDirectoryLocale(directory));
  const tc = useTranslations("common");
  const { run } = useAction();
  const label = t(archived ? "restore" : "archive");
  return (
    <ConfirmDialog
      title={t(archived ? "restoreTitle" : "archiveTitle")}
      body={t(archived ? "restoreBody" : "archiveBody")}
      trigger={
        <Button variant="outline" size="sm">
          {archived ? <RotateCcw aria-hidden /> : <Archive aria-hidden />}
          {label}
        </Button>
      }
      confirmLabel={label}
      cancelLabel={tc("cancel")}
      onConfirm={async () =>
        Boolean(await run(() => setDirectoryArchive(directory, organizationId, id, revision, !archived)))
      }
    />
  );
}
