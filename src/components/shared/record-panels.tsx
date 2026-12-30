"use client";

import { ConfirmDialog } from "@/components/ui/overlay";
import { useFormatLocale } from "@/components/format-locale";
import { CheckCircle2, Circle, Download, FileText, MessageCircle, Paperclip, Trash2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { Card, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { DateTimeInput, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { deleteAttachment, getAttachmentUrl, saveActivity, setActivityStatus } from "@/features/records/actions";
import { useAction } from "@/hooks/use-action";
import { relatedActivityTime } from "@/features/activities/related-activity-time";
import { WorkspaceDocumentMetadata } from "@/features/records/workspace-document-metadata";
import { RecordNotesPanel } from "@/features/records/record-notes-panel";
import type { LoadedRecordNotes, RecordNoteEntity } from "@/features/records/record-notes-model";
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES } from "@/lib/files";
import { useAttachmentUpload } from "@/features/records/use-attachment-upload";
import { RelativeTime } from "@/components/shared/relative-time";
import { cn, formatBytes, formatDateTime } from "@/lib/utils";

export { Timeline } from "@/features/records/record-timeline";
export type { TimelineEntry } from "@/features/records/timeline-filter-model";

export type RelatedActivity = {
  id: string;
  type: string;
  subject: string;
  status: string;
  due_at: string | null;
  start_at: string | null;
  owner_name: string | null;
  priority: string;
  can_change_status: boolean;
};

export function ActivitiesPanel({
  activities,
  link,
  timezone,
  canCreate,
  allowStatusChanges = true,
  whatsappHref,
  composeEmailHref,
}: {
  activities: RelatedActivity[];
  link: Partial<Record<"lead_id" | "contact_id" | "company_id" | "deal_id" | "quotation_id", string>>;
  timezone: string;
  canCreate: boolean;
  allowStatusChanges?: boolean;
  whatsappHref?: string | null;
  composeEmailHref?: string | null;
}) {
  const t = useTranslations("activities");
  const tc = useTranslations("common");
  const tt = useTranslations("activities.types");
  const tp = useTranslations("priority");
  const tcom = useTranslations("communication");
  const formatLocale = useFormatLocale();
  const { run, pending } = useAction();
  const [type, setType] = useState("follow_up");
  const calendar = useTranslations("calendar");
  const [timeError, setTimeError] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);
  // Shown at once; the refreshed page brings the full row a moment later.
  const [justAdded, setJustAdded] = useState<RelatedActivity | null>(null);
  const shown =
    justAdded && !activities.some((activity) => activity.id === justAdded.id) ? [justAdded, ...activities] : activities;

  return (
    <Card id="record-activities" className="scroll-mt-20">
      <CardHeader
        title={t("title")}
        actions={
          whatsappHref || composeEmailHref ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              {composeEmailHref && (
                <Link href={composeEmailHref} className="text-xs font-medium text-primary hover:underline">
                  {tcom("composeLinked")}
                </Link>
              )}
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-success hover:underline"
                  title={tcom("whatsappManual")}
                >
                  <MessageCircle className="size-3.5" />
                  {tc("whatsapp")}
                </a>
              )}
            </div>
          ) : undefined
        }
      />
      {canCreate ? (
        <form
          ref={formRef}
          className="grid gap-3 border-b border-border p-4 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const time = relatedActivityTime(f.get("at"), timezone, type);
            if (!time.ok) {
              setTimeError(calendar("invalidLocalTime"));
              return;
            }
            setTimeError(undefined);
            const subject = String(f.get("subject") ?? "").trim();
            const isLog = type === "call" || type === "whatsapp";
            void run(
              () =>
                saveActivity({
                  type,
                  subject: f.get("subject"),
                  priority: f.get("priority"),
                  status: isLog ? "completed" : "open",
                  due_at: time.due_at,
                  start_at: time.start_at,
                  end_at: time.end_at,
                  direction: isLog ? "outbound" : null,
                  ...link,
                }),
              {
                onSuccess: (saved) => {
                  formRef.current?.reset();
                  if (!saved?.id) return;
                  setJustAdded({
                    id: saved.id,
                    type,
                    subject,
                    status: isLog ? "completed" : "open",
                    due_at: time.due_at,
                    start_at: time.start_at,
                    owner_name: null,
                    priority: "medium",
                    can_change_status: false,
                  });
                },
              },
            );
          }}
        >
          <FormField label={tc("type")}>
            <Select
              value={type}
              onChange={(e) => setType(e.target.value)}
              options={["follow_up", "task", "call", "meeting", "whatsapp", "reminder"].map((v) => ({
                value: v,
                label: tt(v as "task"),
              }))}
            />
          </FormField>
          <FormField label={t("subject")} required>
            <Input id="record-new-activity" name="subject" required maxLength={300} />
          </FormField>
          <FormField
            className="sm:col-span-2 sm:max-w-80"
            label={type === "meeting" ? t("startAt") : t("dueAt")}
            hint={calendar("timezoneNote", { timezone })}
            error={timeError}
          >
            <DateTimeInput name="at" onChange={() => setTimeError(undefined)} />
          </FormField>
          <input type="hidden" name="priority" value="medium" />
          <Button type="submit" loading={pending} className="sm:col-span-2 sm:justify-self-start">
            {tc("add")}
          </Button>
        </form>
      ) : null}
      <ul className="divide-y divide-border">
        {shown.length === 0 ? <li className="px-5 py-8 text-center text-sm text-muted">{t("emptyTitle")}</li> : null}
        {shown.map((a) => {
          const at = a.due_at ?? a.start_at;
          const overdue = a.status !== "completed" && a.status !== "cancelled" && at && new Date(at) < new Date();
          const done = a.status === "completed";
          return (
            <li key={a.id} className="flex items-start gap-3 px-5 py-3">
              <button
                type="button"
                className="mt-0.5 text-muted hover:text-success disabled:opacity-50"
                disabled={pending || !allowStatusChanges || !a.can_change_status || a.status === "cancelled"}
                onClick={() => void run(() => setActivityStatus(a.id, done ? "open" : "completed"))}
                aria-label={`${done ? t("reopen") : t("complete")}: ${a.subject}`}
                aria-pressed={done}
              >
                {done ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", done && "text-muted line-through")}>{a.subject}</p>
                <p className={cn("text-xs", overdue ? "text-danger" : "text-muted")}>
                  {tt(a.type as "task")} · {at ? formatDateTime(at, formatLocale, timezone) : "—"} ·{" "}
                  {tp(a.priority as "low")}
                  {a.owner_name ? ` · ${a.owner_name}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export type AttachmentRow = {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  owner_name: string | null;
  canDelete?: boolean;
};

export function AttachmentsPanel({
  workspaceId,
  entity,
  entityId,
  attachments,
  canUpload,
}: {
  entity: "lead" | "contact" | "company" | "deal" | "quotation" | "product" | "activity";
  entityId: string;
  workspaceId: string;
  attachments: AttachmentRow[];
  canUpload: boolean;
}) {
  const t = useTranslations("common");
  const confirmText = useTranslations("confirmActions");
  const tc = useTranslations("common");
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const { upload: send, uploading, progress, pending, run } = useAttachmentUpload(entity, entityId, canUpload);
  const upload = async (files: ArrayLike<File>) => {
    await send(files);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <Card id="record-attachments" className="scroll-mt-20">
      <CardHeader
        title={t("attachments")}
        actions={
          canUpload ? (
            <>
              <input
                ref={inputRef}
                type="file"
                className="sr-only"
                accept={Object.keys(ALLOWED_MIME_TYPES).join(",")}
                onChange={(e) => {
                  if (e.target.files) void upload(e.target.files);
                }}
                disabled={uploading || pending}
                aria-label={t("upload")}
              />
              <Button
                size="sm"
                variant="outline"
                loading={uploading}
                disabled={pending}
                onClick={() => inputRef.current?.click()}
              >
                <Upload />
                {t("upload")}
              </Button>
            </>
          ) : undefined
        }
      />
      {canUpload ? (
        <div
          className="mx-4 my-3 rounded-lg border border-dashed border-border-strong px-4 py-3 text-center text-xs text-muted"
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) {
              event.preventDefault();
              event.dataTransfer.dropEffect = uploading || pending ? "none" : "copy";
            }
          }}
          onDrop={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            if (!uploading && !pending) void upload(event.dataTransfer.files);
          }}
        >
          {uploading ? (
            <>
              <progress className="h-2 w-full" max={100} value={progress} aria-label={t("uploadProgress")} />
              <span>{t("uploadPercent", { percent: progress })}</span>
            </>
          ) : (
            t("attachmentDropHint")
          )}
        </div>
      ) : null}
      <ul className="divide-y divide-border">
        {attachments.length === 0 ? (
          <li className="px-5 py-8 text-center text-sm text-muted">
            <Paperclip className="mx-auto mb-2 size-5 text-subtle" />
            {t("noData")} · {formatBytes(MAX_UPLOAD_BYTES)}
          </li>
        ) : null}
        {attachments.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-5 py-2.5">
            <FileText className="size-4 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-sm font-medium rtl:text-right">
                {a.file_name}
              </p>
              <p className="text-xs text-muted">
                {formatBytes(a.size_bytes)} · <RelativeTime value={a.created_at} locale={locale} />
                {a.owner_name ? ` · ${a.owner_name}` : ""}
              </p>
            </div>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`${t("download")} ${a.file_name}`}
              onClick={async () => {
                const r = await getAttachmentUrl(a.id);
                if (r.ok) window.location.href = r.data;
                else toast.error(r.error);
              }}
            >
              <Download />
            </Button>
            {entity !== "activity" ? (
              <WorkspaceDocumentMetadata
                key={workspaceId + a.id}
                workspaceId={workspaceId}
                id={a.id}
                name={a.file_name}
              />
            ) : null}
            {canUpload && a.canDelete !== false ? (
              <ConfirmDialog
                destructive
                title={confirmText("file.title", { name: a.file_name })}
                body={confirmText("file.body")}
                confirmLabel={t("delete")}
                cancelLabel={tc("cancel")}
                trigger={
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`${t("delete")} ${a.file_name}`}
                    disabled={pending}
                  >
                    <Trash2 />
                  </Button>
                }
                onConfirm={() => run(() => deleteAttachment(a.id))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function NotesCard({
  entity,
  entityId,
  canWrite,
  workspaceId,
  timezone,
  names,
  notes,
  children,
}: {
  entity: RecordNoteEntity;
  entityId: string;
  canWrite: boolean;
  workspaceId: string;
  timezone: string;
  names: Record<string, string>;
  notes: LoadedRecordNotes | null;
  children: React.ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <Card id="record-timeline" className="scroll-mt-20">
      <CardHeader title={t("timeline")} />
      <div className="space-y-6 p-5">
        <RecordNotesPanel
          key={workspaceId + ":" + entity + ":" + entityId}
          workspaceId={workspaceId}
          entity={entity}
          entityId={entityId}
          timezone={timezone}
          names={names}
          notes={notes}
          allowWrite={canWrite}
        />
        {children}
      </div>
    </Card>
  );
}
