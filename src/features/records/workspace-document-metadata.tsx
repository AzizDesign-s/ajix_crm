"use client";

import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DocumentHistoryList } from "./document-history";
import { readDocumentMetadata, saveDocumentMetadata } from "./workspace-document-metadata-actions";
import { documentCategories, documentCategory, type DocumentMetadata } from "./workspace-document-metadata-model";

export function WorkspaceDocumentMetadata({
  workspaceId,
  id,
  name,
}: {
  workspaceId: string;
  id: string;
  name: string;
}) {
  const t = useTranslations("workspaceDocumentMetadata");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [metadata, setMetadata] = useState<DocumentMetadata | null>(null);
  const [category, setCategory] = useState<DocumentMetadata["category"]>("uncategorized");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const [discard, setDiscard] = useState<"close" | "reload">();

  function populate(value: DocumentMetadata) {
    setMetadata(value);
    setCategory(value.category);
    setDescription(value.description ?? "");
  }

  async function load() {
    const current = ++request.current;
    setBusy(true);
    setMetadata(null);
    setError("");
    setNotice("");
    try {
      const result = await readDocumentMetadata({ workspaceId, attachmentId: id });
      if (request.current !== current) return;
      if (result.ok) populate(result.data);
      else setError(result.error);
    } catch {
      if (request.current === current) setError(t("unavailable"));
    } finally {
      if (request.current === current) setBusy(false);
    }
  }
  async function save() {
    if (!metadata?.editable || busy) return;
    const current = ++request.current;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await saveDocumentMetadata({
        workspaceId,
        attachmentId: id,
        category,
        description,
        expected: metadata.revision,
      });
      if (request.current !== current) return;
      if (result.ok) {
        populate(result.data);
        setNotice(t("saved"));
      } else setError(result.error);
    } catch {
      if (request.current === current) setError(t("unavailable"));
    } finally {
      if (request.current === current) setBusy(false);
    }
  }

  const dirty = Boolean(metadata && (category !== metadata.category || description !== (metadata.description ?? "")));
  function closeDetails() {
    ++request.current;
    setOpen(false);
    setMetadata(null);
    setBusy(false);
    setError("");
    setNotice("");
    setDescription("");
    setDiscard(undefined);
  }
  function requestClose() {
    if (busy && metadata) return;
    if (dirty) setDiscard("close");
    else closeDetails();
  }
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOpen(true);
          void load();
        } else requestClose();
      }}
      title={t("title")}
      description={name}
      trigger={
        <Button type="button" size="sm" variant="outline">
          <FileText aria-hidden="true" />
          {t("details")}
        </Button>
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={requestClose} disabled={busy && Boolean(metadata)}>
            {common("close")}
          </Button>
          {metadata?.editable ? (
            <Button
              type="button"
              loading={busy}
              disabled={busy || !dirty || Boolean(discard)}
              onClick={() => void save()}
            >
              {common("save")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-3">
        {discard ? (
          <div role="alert" className="space-y-2 rounded-md border border-warning p-3 text-sm">
            <p>{t("discardPrompt")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDiscard(undefined)}>
                {common("keepEditing")}
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  if (discard === "reload") {
                    setDiscard(undefined);
                    void load();
                  } else closeDetails();
                }}
              >
                {common("discardChanges")}
              </Button>
            </div>
          </div>
        ) : null}
        {busy && !metadata ? (
          <p role="status" className="text-sm text-muted">
            {t("loading")}
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-danger">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => (dirty ? setDiscard("reload") : void load())}
            >
              {t("reload")}
            </Button>
          </div>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm">
            {notice}
          </p>
        ) : null}
        {metadata ? (
          <>
            <label className="block space-y-1 text-sm font-medium">
              <span>{t("category")}</span>
              <Select
                value={category}
                disabled={!metadata.editable || busy}
                options={documentCategories.map((value) => ({ value, label: t(value) }))}
                onChange={(event) => {
                  const parsed = documentCategory.safeParse(event.target.value);
                  if (parsed.success) setCategory(parsed.data);
                }}
              />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>{t("description")}</span>
              <Textarea
                rows={4}
                maxLength={500}
                value={description}
                readOnly={!metadata.editable}
                disabled={busy}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            {!metadata.editable ? <p className="text-xs text-muted">{t("readOnly")}</p> : null}
            <DocumentHistoryList key={metadata.revision} workspaceId={workspaceId} attachmentId={id} />
          </>
        ) : null}
      </div>
    </Modal>
  );
}
