"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { FormField } from "@/components/ui/form-field";
import { useAction } from "@/hooks/use-action";
import { createSubtask } from "./create-subtask-action";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DateTimeInput, Input } from "@/components/ui/input";
import { Link, useRouter } from "@/i18n/navigation";
import { taskSubtasks } from "./task-subtasks-action";

type Result = Awaited<ReturnType<typeof taskSubtasks>>;

export function TaskSubtasks({
  task,
  initial,
  canCreate = false,
}: {
  task: string;
  initial: Result;
  canCreate?: boolean;
}) {
  const { run, pending: creating } = useAction();
  const t = useTranslations("taskSubtasks");
  const router = useRouter();
  const [confirm, setConfirm] = useState<{ action: "link" | "unlink"; id: string; subject: string } | null>(null);
  const [state, submit, pending] = useActionState(async (_: Result | null, form: FormData) => {
    const op = form.get("operation");
    if (op === "search") return taskSubtasks(task, op, String(form.get("query") ?? ""));
    if (!confirm || op !== confirm.action) return { status: "invalid" } as const;
    const result = await taskSubtasks(task, op, confirm.id);
    if (result.status === "saved") {
      setConfirm(null);
      router.refresh();
    }
    return result;
  }, null);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("note")} />
      <CardBody className="space-y-3">
        {initial.status === "listed" ? (
          <>
            {initial.rows.length ? (
              <p className="text-sm text-muted">
                {t("progress", { done: initial.rows.filter(({ done }) => done).length, total: initial.rows.length })}
              </p>
            ) : null}
            {initial.rows.length ? (
              <ul className="divide-y divide-border">
                {initial.rows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                    <Link className="break-words text-primary hover:underline" href={`/app/activities/${row.id}`}>
                      {row.subject}
                    </Link>
                    {row.done ? <Badge tone="green">{t("done")}</Badge> : null}
                    {row.removable ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        disabled={pending}
                        onClick={() => setConfirm({ action: "unlink", id: row.id, subject: row.subject })}
                      >
                        {t("remove")}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("empty")}</p>
            )}
            {initial.can_edit && canCreate ? (
              <form
                className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const values = new FormData(form);
                  void run(
                    async () => {
                      const result = await createSubtask({
                        parent: task,
                        subject: String(values.get("subject") ?? ""),
                        due: String(values.get("due") ?? ""),
                      });
                      return result.ok
                        ? result
                        : { ...result, error: t(result.code === "conflict" ? "createConflict" : "createFailed") };
                    },
                    { successMessage: t("created"), onSuccess: () => form.reset() },
                  );
                }}
              >
                <FormField label={t("newTitle")} className="min-w-56 flex-1" required>
                  <Input name="subject" minLength={2} maxLength={300} required />
                </FormField>
                <FormField label={t("newDue")}>
                  <DateTimeInput name="due" />
                </FormField>
                <Button type="submit" loading={creating}>
                  {t("create")}
                </Button>
              </form>
            ) : null}
            {initial.can_edit ? (
              <form action={submit} className="flex flex-wrap items-end gap-2">
                <label className="text-sm">
                  {t("search")}
                  <Input name="query" type="search" minLength={2} maxLength={80} required />
                </label>
                <Button name="operation" value="search" type="submit" variant="outline" loading={pending}>
                  {t("find")}
                </Button>
              </form>
            ) : null}
          </>
        ) : (
          <p role="alert">{t("unavailable")}</p>
        )}
        {state?.status === "matches" ? (
          <ul className="divide-y divide-border" aria-label={t("results")}>
            {state.rows.length ? (
              state.rows.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="break-words">{row.subject}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    disabled={pending}
                    onClick={() => setConfirm({ action: "link", id: row.id, subject: row.subject })}
                  >
                    {t("link")}
                  </Button>
                </li>
              ))
            ) : (
              <li className="text-sm text-muted">{t("noMatches")}</li>
            )}
          </ul>
        ) : state &&
          (state.status === "saved" ||
            state.status === "conflict" ||
            state.status === "invalid" ||
            state.status === "unavailable") ? (
          <p role="status">{t(state.status)}</p>
        ) : null}
        {confirm ? (
          <form action={submit} className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <p className="text-sm">
              {t(confirm.action === "link" ? "confirmLink" : "confirmRemove", { subject: confirm.subject })}
            </p>
            <Button type="submit" name="operation" value={confirm.action} loading={pending}>
              {t("confirm")}
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setConfirm(null)}>
              {t("cancel")}
            </Button>
          </form>
        ) : null}
      </CardBody>
    </Card>
  );
}
