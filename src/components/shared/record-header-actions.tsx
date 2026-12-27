"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { deleteCompany, deleteContact } from "@/features/contacts/actions";
import { deleteDeal } from "@/features/deals/actions";
import { RecordFavoriteButton } from "./record-favorite-button";
import { RecordCopyActions } from "./record-copy-actions";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";

const DELETERS = { contact: deleteContact, company: deleteCompany, deal: deleteDeal } as const;
const LIST_PATH = { contact: "/app/contacts", company: "/app/companies", deal: "/app/deals" } as const;

export function RecordHeaderActions({
  entity,
  id,
  editHref,
  canEdit,
  canDelete,
  favorite,
}: {
  entity: keyof typeof DELETERS;
  id: string;
  editHref: string;
  canEdit: boolean;
  canDelete: boolean;
  favorite: boolean;
}) {
  const tc = useTranslations("common");
  const confirmText = useTranslations("confirmActions");
  const locale = useLocale();
  const router = useRouter();
  const { run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <RecordFavoriteButton kind={entity} id={id} initial={favorite} />
      <RecordCopyActions key={id} kind={entity} id={id} />
      {canEdit ? (
        <Link href={editHref} className={buttonClass("outline")}>
          <Pencil />
          {tc("edit")}
        </Link>
      ) : null}
      {canDelete ? (
        <ConfirmDialog
          trigger={
            <Button variant="danger-outline" size="icon" aria-label={tc("delete")}>
              <Trash2 />
            </Button>
          }
          title={tc("areYouSure")}
          body={confirmText("record.body")}
          confirmLabel={tc("delete")}
          cancelLabel={tc("cancel")}
          destructive
          onConfirm={() =>
            run(() => DELETERS[entity](id), { onSuccess: () => router.push(`/${locale}${LIST_PATH[entity]}`) })
          }
        />
      ) : null}
    </div>
  );
}
