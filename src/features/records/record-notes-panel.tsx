"use client";
import { useFormatLocale } from "@/components/format-locale";
import { Pin, PinOff, Pencil, StickyNote, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { formatDateTime } from "@/lib/utils";
import { CollaborationFacts, MentionPicker } from "./collaboration";
import { addMentions } from "./collaboration-actions";
import { mutateRecordNote } from "./record-notes-actions";
import { NoteFiles } from "./note-files";
import {
  filterLoadedRecordNotes,
  type RecordNoteEntity,
  type RecordNoteFilter,
  type LoadedRecordNotes,
} from "./record-notes-model";

export function RecordNotesPanel({
  workspaceId,
  entity,
  entityId,
  timezone,
  names,
  notes,
  allowWrite,
}: {
  workspaceId: string;
  entity: RecordNoteEntity;
  entityId: string;
  timezone: string;
  names: Record<string, string>;
  notes: LoadedRecordNotes | null;
  allowWrite: boolean;
}) {
  const t = useTranslations("recordNotes");
  const tc = useTranslations("common");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const { run, pending } = useAction();
  const [expanded, setExpanded] = useState(false);
  const tx = useTranslations("collaboration");
  const [body, setBody] = useState("");
  const [people, setPeople] = useState<string[]>([]);
  const [editPeople, setEditPeople] = useState<string[]>([]);
  const [keyword, setKeyword] = useState("");
  const [filter, setFilter] = useState<RecordNoteFilter>("all");
  const [editing, setEditing] = useState<{ id: string; expected: string; body: string } | null>(null);
  const draft = useRef<{ id: string; body: string } | null>(null);
  if (!notes) return allowWrite ? <p className="text-sm text-muted">{t("unavailable")}</p> : null;
  const writable = allowWrite && notes.editable;
  const params = { workspaceId, entity, entityId };
  const collaboration = notes.collaboration;
  const facts = new Map(collaboration?.map((item) => [item.id, item]));
  async function save(input: Parameters<typeof mutateRecordNote>[0], noteId: string, users: string[]) {
    const saved = await mutateRecordNote(input);
    if (!saved.ok || !users.length) return saved;
    const told = await addMentions({ ...params, source: noteId, users });
    return told.ok ? saved : { ...saved, message: tx("savedWithoutMention") };
  }
  const pinned = notes.rows.filter((n) => n.pinned);
  const filtered = filterLoadedRecordNotes(notes.rows, keyword, filter, locale);
  return (
    <section className="space-y-3" aria-label={t("title")}>
      {writable ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const normalized = body.trim();
            if (!normalized || pending) return;
            if (draft.current?.body !== normalized) draft.current = { id: crypto.randomUUID(), body: normalized };
            const noteId = draft.current.id;
            void run(() => save({ ...params, noteId, operation: "add", body: normalized }, noteId, people), {
              onSuccess: () => {
                draft.current = null;
                setBody("");
                setPeople([]);
              },
            });
          }}
        >
          <Textarea
            id="record-new-note"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t("placeholder")}
            maxLength={20000}
            rows={3}
            aria-label={t("add")}
            disabled={pending}
          />
          <div className="flex flex-wrap items-start justify-between gap-2">
            {collaboration ? (
              <MentionPicker target={params} value={people} onChange={setPeople} disabled={pending} />
            ) : null}
            <Button className="ms-auto" type="submit" size="sm" loading={pending} disabled={!body.trim() || pending}>
              <StickyNote aria-hidden />
              {tc("save")}
            </Button>
          </div>
        </form>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-sm font-medium">{t("title")}</p>
        <Button
          size="sm"
          type="button"
          variant="outline"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
            setEditing(null);
          }}
        >
          {expanded ? t("hide") : t("manage")}
        </Button>
      </div>
      {!expanded && pinned.length ? (
        <ul className="space-y-2" aria-label={t("pinned")}>
          {pinned.slice(0, 3).map((n) => (
            <li key={n.id} className="flex min-w-0 gap-2 rounded-md border border-border bg-surface-muted p-2 text-sm">
              <Pin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
              <span className="line-clamp-2 break-words whitespace-pre-wrap">{n.body}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {expanded ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">{t("bounded")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              className="min-w-40 flex-1"
              aria-label={t("searchLoaded")}
              placeholder={t("searchLoaded")}
              maxLength={120}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              disabled={!!editing || pending}
            />
            <div className="flex flex-wrap gap-1" role="group" aria-label={t("filterNotes")}>
              {(["all", "pinned", "mine"] as const).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={filter === value ? "primary" : "outline"}
                  aria-pressed={filter === value}
                  disabled={!!editing || pending}
                  onClick={() => setFilter(value)}
                >
                  {value === "all" ? t("allNotes") : value === "pinned" ? t("pinnedOnly") : t("mineOnly")}
                </Button>
              ))}
            </div>
          </div>
          <p role="status" className="text-xs text-muted">
            {t("showingLoaded", { shown: filtered.length, loaded: notes.rows.length })}
          </p>
          {!notes.rows.length ? (
            <p className="text-sm text-muted">{tc("noData")}</p>
          ) : !filtered.length ? (
            <p className="text-sm text-muted">{t("noLoadedMatches")}</p>
          ) : null}
          <ul className="divide-y divide-border">
            {filtered.map((n) => (
              <li key={n.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  {n.pinned ? (
                    <span className="flex items-center gap-1 font-medium">
                      <Pin className="size-3" aria-hidden />
                      {t("pinned")}
                    </span>
                  ) : null}
                  <span>{n.mine ? t("own") : n.authorId && names[n.authorId] ? names[n.authorId] : "—"}</span>
                  <time dateTime={n.createdAt}>{formatDateTime(n.createdAt, formatLocale, timezone)}</time>
                  {n.updatedAt !== n.createdAt ? <span>{t("changed")}</span> : null}
                </div>
                {editing?.id === n.id ? (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!editing.body.trim() || pending) return;
                      void run(
                        () =>
                          save(
                            {
                              ...params,
                              noteId: n.id,
                              operation: "edit",
                              body: editing.body,
                              expected: editing.expected,
                            },
                            n.id,
                            editPeople,
                          ),
                        { onSuccess: () => setEditing(null) },
                      );
                    }}
                  >
                    <Textarea
                      aria-label={t("edit")}
                      value={editing.body}
                      maxLength={20000}
                      rows={4}
                      disabled={pending}
                      onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                    />
                    {collaboration ? (
                      <MentionPicker target={params} value={editPeople} onChange={setEditPeople} disabled={pending} />
                    ) : null}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(null)}
                        disabled={pending}
                      >
                        {tc("cancel")}
                      </Button>
                      <Button type="submit" size="sm" loading={pending} disabled={!editing.body.trim() || pending}>
                        {tc("save")}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="text-sm break-words whitespace-pre-wrap">{n.body}</p>
                )}
                <CollaborationFacts target={params} item={facts.get(n.id)} timezone={timezone} />
                {notes.files ? (
                  <NoteFiles
                    entity={entity}
                    entityId={entityId}
                    noteId={n.id}
                    files={notes.files[n.id] ?? []}
                    canAttach={writable && n.mine}
                  />
                ) : null}
                {writable && n.mine && editing?.id !== n.id ? (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      size="sm"
                      type="button"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        setEditPeople([]);
                        setEditing({ id: n.id, body: n.body, expected: n.updatedAt });
                      }}
                    >
                      <Pencil aria-hidden />
                      {t("edit")}
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      variant="ghost"
                      disabled={pending}
                      onClick={() =>
                        void run(() =>
                          mutateRecordNote({
                            ...params,
                            noteId: n.id,
                            operation: "pin",
                            pinned: !n.pinned,
                            expected: n.updatedAt,
                          }),
                        )
                      }
                    >
                      {n.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                      {n.pinned ? t("unpin") : t("pin")}
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        if (window.confirm(t("confirmRemove")))
                          void run(() =>
                            mutateRecordNote({ ...params, noteId: n.id, operation: "remove", expected: n.updatedAt }),
                          );
                      }}
                    >
                      <Trash2 aria-hidden />
                      {tc("delete")}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
