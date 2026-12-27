"use client";

import { Download, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ALLOWED_MIME_TYPES } from "@/lib/files";
import { formatBytes } from "@/lib/utils";
import { getAttachmentUrl } from "./actions";
import type { NoteFile, RecordNoteEntity } from "./record-notes-model";
import { useAttachmentUpload } from "./use-attachment-upload";

export function NoteFiles({
  entity,
  entityId,
  noteId,
  files,
  canAttach,
}: {
  entity: RecordNoteEntity;
  entityId: string;
  noteId: string;
  files: NoteFile[];
  canAttach: boolean;
}) {
  const t = useTranslations("recordNotes");
  const tc = useTranslations("common");
  const input = useRef<HTMLInputElement>(null);
  const { upload, uploading, progress, pending } = useAttachmentUpload(entity, entityId, canAttach);
  if (!files.length && !canAttach) return null;
  return (
    <div className="space-y-1">
      {files.length ? (
        <ul className="flex flex-wrap gap-2" aria-label={t("files")}>
          {files.map((file) => (
            <li key={file.id}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="max-w-full"
                aria-label={`${tc("download")} ${file.name}`}
                onClick={async () => {
                  const result = await getAttachmentUrl(file.id);
                  if (result.ok) window.location.href = result.data;
                  else toast.error(result.error);
                }}
              >
                <Download aria-hidden />
                <span className="max-w-48 truncate">{file.name}</span>
                <span className="text-xs text-muted">{formatBytes(file.size)}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {canAttach ? (
        <>
          <input
            ref={input}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept={Object.keys(ALLOWED_MIME_TYPES).join(",")}
            aria-label={t("attachFile")}
            disabled={uploading || pending}
            onChange={(event) => {
              if (event.target.files) void upload(event.target.files, noteId);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            loading={uploading}
            disabled={pending}
            onClick={() => input.current?.click()}
          >
            <Paperclip aria-hidden />
            {uploading ? tc("uploadPercent", { percent: progress }) : t("attachFile")}
          </Button>
        </>
      ) : null}
    </div>
  );
}
