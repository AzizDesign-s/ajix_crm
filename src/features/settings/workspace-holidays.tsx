"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { changeWorkspaceHoliday } from "./workspace-holidays-action";
import type { HolidayRow } from "./workspace-holidays-model";
export function WorkspaceHolidays({ rows, writable }: { rows: HolidayRow[] | null; writable: boolean }) {
  const t = useTranslations("workspaceHolidays"),
    tc = useTranslations("common"),
    router = useRouter();
  const [date, setDate] = useState(""),
    [name, setName] = useState(""),
    [status, setStatus] = useState<"saved" | "invalid" | "limit" | "duplicate" | "stale" | "unavailable" | null>(null),
    [pending, start] = useTransition();
  const change = (input: unknown) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        try {
          const r = await changeWorkspaceHoliday(input);
          setStatus(r.status);
          if (r.status === "saved") {
            setName("");
            setDate("");
            router.refresh();
          }
          resolve(r.status === "saved");
        } catch {
          setStatus("unavailable");
          resolve(false);
        }
      }),
    );
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {!rows ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <>
            {writable ? (
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void change({ operation: "add", date, name });
                }}
              >
                <label className="text-sm">
                  {t("date")}
                  <Input
                    type="date"
                    min="1900-01-01"
                    max="2199-12-31"
                    value={date}
                    required
                    disabled={pending}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label className="min-w-44 flex-1 text-sm">
                  {t("name")}
                  <Input
                    value={name}
                    required
                    maxLength={100}
                    disabled={pending}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <Button type="submit" loading={pending}>
                  {t("add")}
                </Button>
              </form>
            ) : null}
            {status ? (
              <p role="status" className={status === "saved" ? "text-sm text-muted" : "text-sm text-danger"}>
                {t(status)}
              </p>
            ) : null}
            {rows.length ? (
              <ul className="divide-y divide-border">
                {rows.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">{row.name}</p>
                      <time dateTime={row.holiday_date} dir="ltr" className="text-sm text-muted">
                        {row.holiday_date}
                      </time>
                    </div>
                    {writable ? (
                      <ConfirmDialog
                        title={t("remove")}
                        body={t("removeConfirm")}
                        confirmLabel={t("remove")}
                        cancelLabel={tc("cancel")}
                        destructive
                        trigger={
                          <Button type="button" variant="outline" size="sm" disabled={pending}>
                            {t("remove")}
                          </Button>
                        }
                        onConfirm={() => change({ operation: "remove", id: row.id, expected: row.updated_at })}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("empty")}</p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
