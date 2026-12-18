"use client";

import {
  ArrowRightLeft,
  CalendarCheck,
  CheckCircle2,
  Circle,
  Download,
  FileText,
  History,
  Mail,
  MessageCircle,
  Paperclip,
  Phone,
  StickyNote,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateTimeInput, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  addNote,
  createUploadUrl,
  deleteAttachment,
  getAttachmentUrl,
  registerAttachment,
  saveActivity,
  setActivityStatus,
} from "@/features/records/actions";
import { useAction } from "@/hooks/use-action";
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, validateUpload } from "@/lib/files";
import { cn, formatBytes, formatDateTime, formatRelative } from "@/lib/utils";

export type TimelineEntry = {
  kind: "activity" | "note" | "stage" | "change" | "email";
  id: string | null;
  at: string;
  subtype: string | null;
  title: string | null;
  body: string | null;
  status: string | null;
  actor_id: string | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
};

const KIND_ICON = {
  activity: CalendarCheck,
  note: StickyNote,
  stage: ArrowRightLeft,
  change: History,
  email: Mail,
} as const;
const ACTIVITY_ICON: Record<string, typeof Phone> = {
  call: Phone,
  meeting: Users,
  whatsapp: MessageCircle,
  email: Mail,
};

export function Timeline({
  entries,
  names,
  timezone,
}: {
  entries: TimelineEntry[];
  names: Record<string, string>;
  timezone: string;
}) {
  const t = useTranslations("common");
  const ta = useTranslations("activities.types");
  const locale = useLocale();
  if (entries.length === 0) return <EmptyState title={t("noData")} icon={<History />} />;
  return (
    <ol
      className="relative space-y-5 ps-6 before:absolute before:inset-y-1 before:start-2 before:w-px before:bg-border"
      aria-label={t("timeline")}
    >
      {entries.map((e, i) => {
        const Icon =
          e.kind === "activity" && e.subtype && ACTIVITY_ICON[e.subtype]
            ? ACTIVITY_ICON[e.subtype]!
            : KIND_ICON[e.kind];
        const actor = e.actor_id ? (names[e.actor_id] ?? "—") : t("system");
        let title = e.title;
        if (e.kind === "change") {
          const [, verb] = (e.subtype ?? "").split(".");
          title = `${verb ?? e.subtype}`;
        }
        if (e.kind === "stage") title = `${e.body ? `${e.body} → ` : ""}${e.title}`;
        return (
          <li key={`${e.kind}-${e.id ?? i}-${e.at}`} className="relative">
            <span className="absolute -start-6 top-0.5 flex size-4 items-center justify-center rounded-full bg-surface ring-2 ring-border">
              <Icon className="size-2.5 text-muted" aria-hidden />
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="font-medium">
                {e.kind === "activity" && e.subtype ? `${ta(e.subtype as "task")}: ` : ""}
                {title ?? (e.kind === "note" ? t("notes") : "")}
              </span>
              {e.status && e.kind !== "change" ? (
                <StatusBadge status={e.status} label={e.status.replace(/_/g, " ")} />
              ) : null}
            </div>
            <p className="text-xs text-muted">
              {actor} ·{" "}
              <time dateTime={e.at} title={formatDateTime(e.at, locale, timezone)}>
                {formatRelative(e.at, locale)}
              </time>
            </p>
            {e.kind === "note" && e.body ? (
              <p className="mt-1.5 rounded-lg bg-surface-muted px-3 py-2 text-sm whitespace-pre-wrap">{e.body}</p>
            ) : null}
            {e.kind === "activity" && e.body ? <p className="mt-1 text-sm text-muted">{e.body}</p> : null}
            {e.kind === "change" && e.changes ? (
              <ul className="mt-1 space-y-0.5 text-xs text-muted">
                {Object.entries(e.changes)
                  .slice(0, 6)
                  .map(([k, v]) => (
                    <li key={k}>
                      <span className="font-medium text-foreground/80">{k.replace(/_/g, " ")}</span>:{" "}
                      {String(v.from ?? "—").slice(0, 40)} → {String(v.to ?? "—").slice(0, 40)}
                    </li>
                  ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function NoteComposer({
  entity,
  entityId,
  disabled,
}: {
  entity: "lead" | "contact" | "company" | "deal" | "quotation";
  entityId: string;
  disabled?: boolean;
}) {
  const t = useTranslations("activities");
  const tc = useTranslations("common");
  const [body, setBody] = useState("");
  const { run, pending } = useAction();
  if (disabled) return null;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        void run(() => addNote({ body, entity, entity_id: entityId }), { onSuccess: () => setBody("") });
      }}
    >
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={t("notePlaceholder")}
        rows={3}
        aria-label={t("addNote")}
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" loading={pending} disabled={!body.trim()}>
          <StickyNote />
          {tc("save")}
        </Button>
      </div>
    </form>
  );
}

export type RelatedActivity = {
  id: string;
  type: string;
  subject: string;
  status: string;
  due_at: string | null;
  start_at: string | null;
  owner_name: string | null;
  priority: string;
};

export function ActivitiesPanel({
  activities,
  link,
  timezone,
  canCreate,
  whatsappHref,
}: {
  activities: RelatedActivity[];
  link: Partial<Record<"lead_id" | "contact_id" | "company_id" | "deal_id" | "quotation_id", string>>;
  timezone: string;
  canCreate: boolean;
  whatsappHref?: string | null;
}) {
  const t = useTranslations("activities");
  const tc = useTranslations("common");
  const tt = useTranslations("activities.types");
  const tp = useTranslations("priority");
  const tcom = useTranslations("communication");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [type, setType] = useState("follow_up");
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <Card>
      <CardHeader
        title={t("title")}
        actions={
          whatsappHref ? (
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
          ) : undefined
        }
      />
      {canCreate ? (
        <form
          ref={formRef}
          className="grid gap-3 border-b border-border p-4 sm:grid-cols-[140px_1fr_200px_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const at = f.get("at") ? new Date(String(f.get("at"))).toISOString() : null;
            const isLog = type === "call" || type === "whatsapp";
            void run(
              () =>
                saveActivity({
                  type,
                  subject: f.get("subject"),
                  priority: f.get("priority"),
                  status: isLog ? "completed" : "open",
                  due_at: type === "meeting" ? null : at,
                  start_at: type === "meeting" ? at : null,
                  end_at: type === "meeting" && at ? new Date(Date.parse(at) + 3600000).toISOString() : null,
                  direction: isLog ? "outbound" : null,
                  ...link,
                }),
              { onSuccess: () => formRef.current?.reset() },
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
            <Input name="subject" required maxLength={300} />
          </FormField>
          <FormField label={type === "meeting" ? t("startAt") : t("dueAt")}>
            <DateTimeInput name="at" />
          </FormField>
          <input type="hidden" name="priority" value="medium" />
          <Button type="submit" loading={pending}>
            {tc("add")}
          </Button>
        </form>
      ) : null}
      <ul className="divide-y divide-border">
        {activities.length === 0 ? (
          <li className="px-5 py-8 text-center text-sm text-muted">{t("emptyTitle")}</li>
        ) : null}
        {activities.map((a) => {
          const at = a.due_at ?? a.start_at;
          const overdue = a.status !== "completed" && a.status !== "cancelled" && at && new Date(at) < new Date();
          const done = a.status === "completed";
          return (
            <li key={a.id} className="flex items-start gap-3 px-5 py-3">
              <button
                type="button"
                className="mt-0.5 text-muted hover:text-success disabled:opacity-50"
                disabled={pending || !canCreate}
                onClick={() => void run(() => setActivityStatus(a.id, done ? "open" : "completed"))}
                aria-label={done ? t("reopen") : t("complete")}
                aria-pressed={done}
              >
                {done ? <CheckCircle2 className="size-4 text-success" /> : <Circle className="size-4" />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", done && "text-muted line-through")}>{a.subject}</p>
                <p className={cn("text-xs", overdue ? "text-danger" : "text-muted")}>
                  {tt(a.type as "task")} · {at ? formatDateTime(at, locale, timezone) : "—"} · {tp(a.priority as "low")}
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
};

export function AttachmentsPanel({
  entity,
  entityId,
  attachments,
  canUpload,
}: {
  entity: "lead" | "contact" | "company" | "deal" | "quotation" | "product";
  entityId: string;
  attachments: AttachmentRow[];
  canUpload: boolean;
}) {
  const t = useTranslations("common");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    const problem = validateUpload(file.name, file.type, file.size);
    if (problem) return toast.error(problem);
    setUploading(true);
    try {
      const prepared = await createUploadUrl({
        entity,
        entityId,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
      });
      if (!prepared.ok) return toast.error(prepared.error);
      const res = await fetch(prepared.data.signedUrl, {
        method: "PUT",
        headers: { "content-type": file.type, "x-upsert": "false" },
        body: file,
      });
      if (!res.ok) return toast.error(t("unknownError"));
      await run(() =>
        registerAttachment({
          entity,
          entityId,
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
          path: prepared.data.path,
        }),
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <Card>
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
                onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
                aria-label={t("upload")}
              />
              <Button size="sm" variant="outline" loading={uploading} onClick={() => inputRef.current?.click()}>
                <Upload />
                {t("upload")}
              </Button>
            </>
          ) : undefined
        }
      />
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
              <p className="truncate text-sm font-medium">{a.file_name}</p>
              <p className="text-xs text-muted">
                {formatBytes(a.size_bytes)} · {formatRelative(a.created_at, locale)}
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
            {canUpload ? (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`${t("delete")} ${a.file_name}`}
                disabled={pending}
                onClick={() => void run(() => deleteAttachment(a.id))}
              >
                <Trash2 />
              </Button>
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
  children,
}: {
  entity: "lead" | "contact" | "company" | "deal" | "quotation";
  entityId: string;
  canWrite: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <Card>
      <CardHeader title={t("timeline")} />
      <div className="space-y-6 p-5">
        <NoteComposer entity={entity} entityId={entityId} disabled={!canWrite} />
        {children}
      </div>
    </Card>
  );
}
