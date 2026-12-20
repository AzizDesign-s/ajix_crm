"use client";
import { Eye, EyeOff, Send, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Sheet } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { changeAnnouncementVisibility, removeAnnouncementDraft } from "./announcement-actions";
import { announcementCopy } from "./announcement-copy";

export function AnnouncementMenu({
  id,
  title,
  body,
  published,
  timing,
  audience,
  schedule,
}: {
  id: string;
  title: string;
  body: string;
  published: boolean;
  timing: "now" | "later" | null;
  audience: string;
  schedule: string;
}) {
  const t = useTranslations("common");
  const c = announcementCopy(useLocale());
  const { run, pending } = useAction();
  const visibility = published ? c.unpublish : timing === "later" ? c.publishLater : c.publishNow;
  return (
    <div className="flex items-center gap-1">
      <Sheet
        trigger={
          <Button size="icon-sm" variant="ghost" aria-label={c.preview} title={c.preview}>
            <Eye aria-hidden />
          </Button>
        }
        title={title}
        description={audience}
      >
        <div className="space-y-2">
          <p className="text-xs text-muted">{schedule}</p>
          <p className="break-words whitespace-pre-wrap">{body}</p>
        </div>
      </Sheet>
      {published || timing ? (
        <ConfirmDialog
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label={visibility} title={visibility} disabled={pending}>
              {published ? <EyeOff aria-hidden /> : <Send aria-hidden />}
            </Button>
          }
          title={visibility + " · " + title}
          body={(published ? c.unpublishBody : c.publishBody) + " (" + audience + ")"}
          confirmLabel={visibility}
          cancelLabel={t("cancel")}
          onConfirm={() => run(() => changeAnnouncementVisibility(id, !published))}
        >
          <p className="text-sm text-muted">{schedule}</p>
          {!published ? <p className="mt-2 text-sm text-muted">{c.inAppOnly}</p> : null}
        </ConfirmDialog>
      ) : null}
      {!published ? (
        <ConfirmDialog
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label={t("delete")} title={t("delete")} disabled={pending}>
              <Trash2 aria-hidden />
            </Button>
          }
          title={t("delete") + " · " + title}
          body={c.deleteBody}
          destructive
          confirmLabel={t("delete")}
          cancelLabel={t("cancel")}
          onConfirm={() => run(() => removeAnnouncementDraft(id))}
        />
      ) : null}
    </div>
  );
}
