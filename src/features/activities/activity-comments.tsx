"use client";

import { useFormatLocale } from "@/components/format-locale";
import { Reply } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { formatDateTime } from "@/lib/utils";
import { CollaborationFacts, MentionPicker } from "@/features/records/collaboration";
import { addMentions } from "@/features/records/collaboration-actions";
import { threadComments, type CollaborationItem } from "@/features/records/collaboration-model";
import { changeActivityComment } from "./activity-comment-action";
import {
  filterLoadedActivityComments,
  shouldClearActivityCommentDraft,
  type ActivityComment,
} from "./activity-comment-model";

export function ActivityComments({
  activity,
  workspaceId,
  collaboration,
  editable,
  rows,
  timezone,
}: {
  activity: string;
  workspaceId: string;
  collaboration: CollaborationItem[] | null;
  editable: boolean;
  rows: ActivityComment[] | null;
  timezone: string;
}) {
  const t = useTranslations("workspaceActivityComments");
  const tc = useTranslations("common");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const tx = useTranslations("collaboration");
  const [people, setPeople] = useState<string[]>([]);
  const [replyTo, setReplyTo] = useState<ActivityComment | null>(null);
  const [mentionFailed, setMentionFailed] = useState(false);
  const target = { workspaceId, entity: "activity" as const, entityId: activity };
  const facts = new Map(collaboration?.map((item) => [item.id, item]));
  const [keyword, setKeyword] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const [editing, setEditing] = useState<ActivityComment | null>(null);
  const [message, setMessage] = useState<"failed" | "saved" | "removed" | null>(null);
  const [pending, start] = useTransition();
  const field = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);
  const createId = useRef<string | null>(null);
  const filtered = filterLoadedActivityComments(rows ?? [], keyword, mineOnly, locale);
  const threads = threadComments(filtered, collaboration);
  function reset() {
    createId.current = null;
    setDraft("");
    setEditing(null);
    setReplyTo(null);
    setPeople([]);
  }
  function submit(item?: ActivityComment, remove = false) {
    if (pending || inFlight.current) return Promise.resolve(false);
    const text = draft.trim();
    if (!remove && (!text || text.length > 2000)) return Promise.resolve(false);
    inFlight.current = true;
    if (!item && !remove && !createId.current) createId.current = crypto.randomUUID();
    return new Promise<boolean>((resolve) =>
      start(async () => {
        try {
          const ok = await changeActivityComment({
            activity,
            operation: remove ? "remove" : item ? "edit" : "add",
            ...(item ? { comment: item.id, expected: item.updated_at } : { comment: createId.current }),
            ...(!remove ? { body: text } : {}),
            ...(!item && !remove && replyTo ? { parent: replyTo.id } : {}),
          });
          const source = item?.id ?? createId.current;
          const told =
            !ok || remove || !people.length || !source || (await addMentions({ ...target, source, users: people })).ok;
          setMentionFailed(!told);
          setMessage(ok ? (remove ? "removed" : "saved") : "failed");
          if (ok) {
            if (shouldClearActivityCommentDraft(remove ? "remove" : item ? "edit" : "add", item?.id, editing?.id)) {
              reset();
            }
            router.refresh();
          }
          resolve(ok);
        } catch {
          setMessage("failed");
          resolve(false);
        } finally {
          inFlight.current = false;
        }
      }),
    );
  }
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {rows === null ? (
          <p role="alert" className="text-sm text-danger">
            {t("unavailable")}
          </p>
        ) : (
          <>
            {editable ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(editing ?? undefined);
                }}
                className="space-y-2"
              >
                <label className="block text-sm font-medium">
                  {editing ? t("edit") : replyTo ? tx("replyingTo", { name: replyTo.author ?? t("former") }) : t("add")}
                  <Textarea
                    ref={field}
                    className="mt-1"
                    value={draft}
                    maxLength={2000}
                    required
                    disabled={pending}
                    placeholder={t("placeholder")}
                    onChange={(e) => {
                      createId.current = null;
                      setDraft(e.target.value);
                    }}
                  />
                </label>
                {collaboration ? (
                  <MentionPicker target={target} value={people} onChange={setPeople} disabled={pending} />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" loading={pending} disabled={!draft.trim()}>
                    {editing ? tc("save") : replyTo ? tx("reply") : t("add")}
                  </Button>
                  {editing || draft || replyTo ? (
                    <Button type="button" variant="outline" disabled={pending} onClick={reset}>
                      {tc("cancel")}
                    </Button>
                  ) : null}
                </div>
              </form>
            ) : null}
            {message ? (
              <p role="status" className={message === "failed" ? "text-sm text-danger" : "text-sm"}>
                {t(message)}
              </p>
            ) : null}
            {mentionFailed ? (
              <p role="alert" className="text-sm text-danger">
                {tx("savedWithoutMention")}
              </p>
            ) : null}
            {!rows.length ? (
              <p className="text-sm text-muted">{t("empty")}</p>
            ) : (
              <>
                <p className="text-xs text-muted">{t("latest")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="search"
                    value={keyword}
                    maxLength={120}
                    onChange={(event) => setKeyword(event.target.value)}
                    aria-label={t("searchLoaded")}
                    placeholder={t("searchLoaded")}
                    className="min-w-40 flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant={mineOnly ? "primary" : "outline"}
                    aria-pressed={mineOnly}
                    onClick={() => setMineOnly(!mineOnly)}
                  >
                    {t("mine")}
                  </Button>
                </div>
                {filtered.length === 0 ? (
                  <p role="status" className="text-sm text-muted">
                    {t("noMatches")}
                  </p>
                ) : null}
                <ul className="divide-y divide-border">
                  {threads.map(({ row, reply }) => (
                    <li
                      key={row.id}
                      className={reply ? "ms-6 space-y-2 border-s-2 border-border py-3 ps-3" : "space-y-2 py-3"}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{row.author ?? t("former")}</p>
                          <p className="text-xs text-muted">
                            {formatDateTime(row.created_at, formatLocale, timezone)}
                            {row.created_at !== row.updated_at ? " · " + t("edited") : ""}
                          </p>
                        </div>
                        {editable && row.mine ? (
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                reset();
                                setEditing(row);
                                setDraft(row.body);
                              }}
                              disabled={pending || Boolean(draft.trim())}
                            >
                              {t("edit")}
                            </Button>
                            <ConfirmDialog
                              title={t("remove")}
                              body={t("confirm")}
                              confirmLabel={t("remove")}
                              cancelLabel={tc("cancel")}
                              destructive
                              trigger={
                                <Button size="sm" variant="danger-outline" disabled={pending}>
                                  {t("remove")}
                                </Button>
                              }
                              onConfirm={() => submit(row, true)}
                            />
                          </div>
                        ) : null}
                      </div>
                      <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
                        {row.body}
                      </p>
                      <CollaborationFacts target={target} item={facts.get(row.id)} timezone={timezone} />
                      {editable && collaboration && !facts.get(row.id)?.parent ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={pending || Boolean(draft.trim())}
                          onClick={() => {
                            reset();
                            setReplyTo(row);
                            field.current?.focus();
                          }}
                        >
                          <Reply aria-hidden className="rtl:-scale-x-100" />
                          {tx("reply")}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
