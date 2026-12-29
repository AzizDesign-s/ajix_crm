"use client";

import { Archive, ArchiveRestore, Ellipsis, PencilLine, Tags, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, DropdownMenu } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { useRouter } from "@/i18n/navigation";
import { commercialCopy } from "./commercial-copy";
import { deleteUnusedPackage, setPackageAvailability } from "./package-actions";

/** Everything that can be done to one package, in one menu, so a row stays one line. */
export function PackageCatalogActions({
  id,
  name,
  available,
  neverPublished,
}: {
  id: string;
  name: string;
  available: boolean;
  neverPublished: boolean;
}) {
  const c = commercialCopy(useLocale());
  const tc = useTranslations("common");
  const router = useRouter();
  const { run, pending } = useAction();
  const [asking, setAsking] = useState<"availability" | "delete">();
  const label = available ? c.archive : c.restore;
  return (
    <>
      <DropdownMenu
        trigger={
          <Button type="button" size="icon-sm" variant="ghost" aria-label={c.actions + ": " + name} disabled={pending}>
            <Ellipsis />
          </Button>
        }
        items={[
          {
            label: c.editPricing,
            icon: <Tags aria-hidden />,
            onSelect: () => router.push("/admin/packages/" + id + "?view=pricing"),
          },
          {
            label: c.editPackage,
            icon: <PencilLine aria-hidden />,
            onSelect: () => router.push("/admin/packages/" + id + "?view=details"),
          },
          {
            label,
            icon: available ? <Archive aria-hidden /> : <ArchiveRestore aria-hidden />,
            onSelect: () => setAsking("availability"),
          },
          ...(neverPublished
            ? [
                {
                  label: c.deleteDraft,
                  icon: <Trash2 aria-hidden />,
                  destructive: true,
                  onSelect: () => setAsking("delete"),
                },
              ]
            : []),
        ]}
      />
      <ConfirmDialog
        open={asking === "availability"}
        onOpenChange={(open) => setAsking(open ? "availability" : undefined)}
        title={label + " · " + name}
        body={available ? c.archiveBody : c.restoreBody}
        confirmLabel={label}
        cancelLabel={tc("cancel")}
        onConfirm={() => run(() => setPackageAvailability(id, !available))}
      />
      <ConfirmDialog
        open={asking === "delete"}
        onOpenChange={(open) => setAsking(open ? "delete" : undefined)}
        title={c.deleteDraft + " · " + name}
        body={c.deleteBody}
        confirmLabel={c.deleteDraft}
        cancelLabel={tc("cancel")}
        destructive
        onConfirm={() => run(() => deleteUnusedPackage(id))}
      />
    </>
  );
}
