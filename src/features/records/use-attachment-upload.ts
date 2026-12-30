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
  /** True only when the file is stored and listed on the record. */
  const upload = async (files: ArrayLike<File>, noteId?: string): Promise<boolean> => {
    const refuse = (message: string) => {
      toast.error(message);
      return false;
    };
    if (!allowed || inFlight.current || pending) return false;
    const selection = selectSingleAttachment(files);
    if (selection.kind === "none") return false;
    if (selection.kind === "multiple") return refuse(t("attachmentSingleFile"));
    const file = selection.file;
    const problem = validateUpload(file.name, file.type, file.size);
    if (problem) return refuse(readable(problem));
    inFlight.current = true;
    setProgress(0);
    setUploading(true);
    try {
      const request = { entity, entityId, fileName: file.name, mimeType: file.type, size: file.size };
      const prepared = await createUploadUrl(request);
      if (!prepared.ok) return refuse(prepared.error);
      if (!(await uploadWithProgress(prepared.data.signedUrl, file, setProgress))) return refuse(t("unknownError"));
      return await run(() =>
        registerAttachment({ ...request, path: prepared.data.path, ...(noteId ? { noteId } : {}) }),
      );
    } catch {
      return refuse(t("unknownError"));
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  };
  return { upload, uploading, progress, pending, run };
}
