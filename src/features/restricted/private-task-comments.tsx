"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { formatDateTime } from "@/lib/utils";
import { changeLitePrivateComment } from "./private-task-comment-action";
import type { LitePrivateComments } from "./private-task-comment-model";

export function LitePrivateTaskComments({
  workspace,
  task,
  data,
}: {
  workspace: string;
  task: string;
  data: LitePrivateComments;
}) {
  const t = useTranslations("litePrivateComments");
  const tc = useTranslations("common");
  const formatLocale = useFormatLocale();
  const { run, pending } = useAction();
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<LitePrivateComments["rows"][number] | null>(null);
  const candidate = useRef<string | null>(null);
  const clear = () => {
    setEditing(null);
    setBody("");
    candidate.current = null;
  };
  return (
    <Card>
      <CardHeader title={t("title")} description={t("privacy")} />
      <CardBody className="space-y-4">
        {data.editable ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!body.trim()) return;
              if (editing) {
                void run(
                  () =>
                    changeLitePrivateComment({
                      workspace,
                      task,
                      operation: "edit",
                      comment: editing.id,
                      body,
                      expected: editing.updated_at,
                    }),
                  { onSuccess: clear },
                );
              } else {
                candidate.current ??= crypto.randomUUID();
                void run(
                  () =>
                    changeLitePrivateComment({ workspace, task, operation: "add", comment: candidate.current, body }),
                  { onSuccess: clear },
                );
              }
            }}
          >
            <FormField label={editing ? t("edit") : t("add")} required>
              <Textarea
                rows={4}
                maxLength={2000}
                value={body}
                disabled={pending}
                onChange={(e) => {
                  setBody(e.target.value);
                  if (!editing) candidate.current = null;
                }}
              />
            </FormField>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" loading={pending} disabled={!body.trim()}>
                {tc("save")}
              </Button>
              {editing ? (
                <Button type="button" variant="outline" size="sm" disabled={pending} onClick={clear}>
                  {tc("cancel")}
                </Button>
              ) : null}
            </div>
          </form>
        ) : (
          <p className="text-sm text-muted">{t("readOnly")}</p>
        )}
        {!data.rows.length ? (
          <p className="text-sm text-muted">{t("empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.rows.map((row) => (
              <li key={row.id} className="space-y-2 py-3">
                <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
                  {row.body}
                </p>
                <time className="text-xs text-muted" dateTime={row.created_at}>
                  {formatDateTime(row.created_at, formatLocale, "UTC")} UTC
                </time>
                {data.editable ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        setEditing(row);
                        setBody(row.body);
                      }}
                    >
                      {tc("edit")}
                    </Button>
                    <ConfirmDialog
                      title={t("remove")}
                      body={t("removeConfirm")}
                      confirmLabel={tc("delete")}
                      cancelLabel={tc("cancel")}
                      destructive
                      trigger={
                        <Button type="button" variant="danger-outline" size="sm" disabled={pending}>
                          {tc("delete")}
                        </Button>
                      }
                      onConfirm={() =>
                        run(
                          () =>
                            changeLitePrivateComment({
                              workspace,
                              task,
                              operation: "remove",
                              comment: row.id,
                              expected: row.updated_at,
                            }),
                          {
                            onSuccess: () => {
                              if (editing?.id === row.id) clear();
                            },
                          },
                        )
                      }
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">{t("limit")}</p>
      </CardBody>
    </Card>
  );
}
