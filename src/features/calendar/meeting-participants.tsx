"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { meetingParticipants } from "./meeting-participants-action";

type Result = Awaited<ReturnType<typeof meetingParticipants>>;
export function MeetingParticipants({ meeting, initial }: { meeting: string; initial: Result }) {
  const t = useTranslations("meetingParticipants");
  const router = useRouter();
  const [confirm, setConfirm] = useState<{ action: "add" | "remove"; id: string; name: string } | null>(null);
  const [state, submit, pending] = useActionState(async (_: Result | null, form: FormData) => {
    const op = form.get("operation");
    if (op === "search") return meetingParticipants(meeting, op, String(form.get("query") ?? ""));
    if (!confirm || op !== confirm.action) return { status: "invalid" } as const;
    const result = await meetingParticipants(meeting, op, confirm.id);
    if (result.status === "saved") {
      setConfirm(null);
      router.refresh();
    }
    return result;
  }, null);
  return (
    <Card className="min-w-0">
      <CardHeader title={t("title")} description={t("note")} />
      <CardBody className="min-w-0 space-y-3">
        {initial.status === "listed" ? (
          <>
            {initial.rows.length ? (
              <ul className="divide-y divide-border" aria-label={t("title")}>
                {initial.rows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 break-words">{row.name}</span>
                    {initial.can_edit ? (
                      <Button
                        size="sm"
                        type="button"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => setConfirm({ action: "remove", id: row.id, name: row.name })}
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
            {initial.can_edit ? (
              <form action={submit} className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 text-sm">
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
          <p role="alert" className="text-sm text-danger">
            {t("unavailable")}
          </p>
        )}
        {state?.status === "matches" ? (
          <ul aria-label={t("results")} className="divide-y divide-border">
            {state.rows.length ? (
              state.rows.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">{row.name}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setConfirm({ action: "add", id: row.id, name: row.name })}
                  >
                    {t("add")}
                  </Button>
                </li>
              ))
            ) : (
              <li className="text-sm text-muted">{t("noMatches")}</li>
            )}
          </ul>
        ) : state && state.status !== "listed" ? (
          <p role="status">{t(state.status)}</p>
        ) : null}
        {confirm ? (
          <form action={submit} className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <p className="text-sm">
              {t(confirm.action === "add" ? "confirmAdd" : "confirmRemove", { name: confirm.name })}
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
