"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { RecordPicker, type PickedKind, type PickedRecord } from "@/components/shared/record-picker";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { useAttachmentUpload } from "./use-attachment-upload";

/** Adds a file from the Documents page. Every file belongs to a record, so the person picks that first. */
export function UploadDocument({ kinds }: { kinds: readonly PickedKind[] }) {
  const t = useTranslations("workspaceDocuments");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [record, setRecord] = useState<PickedRecord | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const { upload, uploading, progress, pending } = useAttachmentUpload(
    record?.kind ?? "lead",
    record?.id ?? "",
    record !== null,
  );
  const busy = uploading || pending;
  const change = (next: boolean) => {
    if (busy) return;
    setOpen(next);
    setRecord(null);
    setFile(null);
  };
  return (
    <Modal
      open={open}
      onOpenChange={change}
      title={t("uploadTitle")}
      description={t("uploadHelp")}
      trigger={
        <Button>
          <Upload />
          {t("upload")}
        </Button>
      }
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={() => change(false)}>
            {tc("cancel")}
          </Button>
          <Button
            loading={busy}
            disabled={!record || !file}
            onClick={async () => {
              if (file && (await upload([file]))) {
                setOpen(false);
                setRecord(null);
                setFile(null);
              }
            }}
          >
            {t("upload")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormField label={t("uploadRecord")} hint={t("uploadRecordHint")} required>
          <RecordPicker label={t("uploadRecord")} kinds={kinds} value={record} onChange={setRecord} />
        </FormField>
        <FormField label={t("uploadFile")} required>
          <Input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </FormField>
        {uploading ? (
          <progress className="h-2 w-full" max={100} value={progress} aria-label={t("uploadTitle")} />
        ) : null}
      </div>
    </Modal>
  );
}
