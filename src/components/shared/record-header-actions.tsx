"use client";

import { Pencil, Star, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { deleteCompany, deleteContact } from "@/features/contacts/actions";
import { deleteDeal } from "@/features/deals/actions";
import { toggleFavorite } from "@/features/shell/actions";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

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
  const tn = useTranslations("nav");
  const locale = useLocale();
  const router = useRouter();
  const { run } = useAction();
  const [fav, setFav] = useState(favorite);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="icon"
        aria-pressed={fav}
        aria-label={tn("favorites")}
        title={tn("favorites")}
        onClick={() =>
          void run(() => toggleFavorite(entity, id), {
            onSuccess: (v) => setFav(Boolean(v)),
            successMessage: tn("favorites"),
          })
        }
      >
        <Star className={cn(fav && "fill-warning text-warning")} />
      </Button>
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
          body={tc("cannotUndo")}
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
