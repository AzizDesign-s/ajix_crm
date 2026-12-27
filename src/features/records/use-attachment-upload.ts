"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useAction } from "@/hooks/use-action";
import { useActionMessage } from "@/hooks/use-action-message";
import { validateUpload } from "@/lib/files";
import { uploadWithProgress } from "@/lib/upload-with-progress";
import { createUploadUrl, registerAttachment } from "./actions";
import { selectSingleAttachment } from "./workspace-attachment-selection";

/** One private upload at a time, used by the record's file list and by its notes. */
export function useAttachmentUpload(
  entity: "lead" | "contact" | "company" | "deal" | "quotation" | "product" | "activity",
  entityId: string,
  allowed: boolean,
) {
  const t = useTranslations("common");
  const { run, pending } = useAction();
  const readable = useActionMessage();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const inFlight = useRef(false);
  const upload = async (files: ArrayLike<File>, noteId?: string) => {
    if (!allowed || inFlight.current || pending) return;
    const selection = selectSingleAttachment(files);
    if (selection.kind === "none") return;
    if (selection.kind === "multiple") return toast.error(t("attachmentSingleFile"));
    const file = selection.file;
    const problem = validateUpload(file.name, file.type, file.size);
    if (problem) return toast.error(readable(problem));
    inFlight.current = true;
    setProgress(0);
    setUploading(true);
    try {
      const request = { entity, entityId, fileName: file.name, mimeType: file.type, size: file.size };
      const prepared = await createUploadUrl(request);
      if (!prepared.ok) return toast.error(prepared.error);
      if (!(await uploadWithProgress(prepared.data.signedUrl, file, setProgress)))
        return toast.error(t("unknownError"));
      await run(() => registerAttachment({ ...request, path: prepared.data.path, ...(noteId ? { noteId } : {}) }));
    } catch {
      toast.error(t("unknownError"));
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  };
  return { upload, uploading, progress, pending, run };
}
