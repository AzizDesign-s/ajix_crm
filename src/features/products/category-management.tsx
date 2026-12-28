"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import type { CategoryManagementRow } from "./category-model";
import { manageProductCategory } from "./category-action";

function CategoryRow({ row }: { row: CategoryManagementRow }) {
  const t = useTranslations("workspaceProductCategoryLifecycle"),
    tc = useTranslations("common"),
    router = useRouter();
  const [name, setName] = useState(row.name),
    [editing, setEditing] = useState(false),
    [result, setResult] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const operation = row.archived_at ? "restore" : "archive";
  const change = (op: "archive" | "restore" | "rename") =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        try {
          const r = await manageProductCategory(
            op === "rename"
              ? { id: row.id, expected: row.updated_at, operation: op, name }
              : { id: row.id, expected: row.updated_at, operation: op },
          );
          setResult(r.status);
          if (r.status === "saved") {
            setEditing(false);
            router.refresh();
          }
          resolve(r.status === "saved");
        } catch {
          setResult("unavailable");
          resolve(false);
        }
      }),
    );
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <span className="min-w-0 text-sm font-medium break-words">
        {row.name}
        {row.archived_at ? <span className="ms-2 text-xs text-muted">{t("archived")}</span> : null}
      </span>
      {editing ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void change("rename");
          }}
        >
          <Input
            aria-label={t("name")}
            value={name}
            maxLength={100}
            required
            onChange={(e) => setName(e.target.value)}
            disabled={pending}
          />
          <Button type="submit" size="sm" loading={pending}>
            {tc("save")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)} disabled={pending}>
            {tc("cancel")}
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {!row.archived_at ? (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => {
                setName(row.name);
                setEditing(true);
              }}
              disabled={pending}
            >
              {t("rename")}
            </Button>
          ) : null}
          <ConfirmDialog
            title={t(operation)}
            body={t(row.archived_at ? "restoreConfirm" : "archiveConfirm")}
            confirmLabel={t(operation)}
            cancelLabel={tc("cancel")}
            destructive={!row.archived_at}
            trigger={
              <Button type="button" variant="outline" size="sm" disabled={pending}>
                {t(operation)}
              </Button>
            }
            onConfirm={() => change(operation)}
          />
        </div>
      )}
      {result && result !== "saved" ? (
        <p role="status" className="basis-full text-xs text-danger">
          {t(result as "invalid" | "duplicate" | "stale" | "in_use" | "unavailable")}
        </p>
      ) : null}
    </li>
  );
}
export function ProductCategoryManagement({ rows }: { rows: CategoryManagementRow[] | null }) {
  const t = useTranslations("workspaceProductCategoryLifecycle");
  return (
    <Card>
      <CardBody>
        <Disclosure label={t("title")} className="-m-2">
          <div className="px-2 pb-2">
            <p className="mb-2 text-sm text-muted">{t("description")}</p>
            {!rows ? (
              <p role="status" className="text-sm text-muted">
                {t("unavailable")}
              </p>
            ) : rows.length === 0 ? (
              <p className="text-sm text-muted">{t("empty")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {rows.map((row) => (
                  <CategoryRow key={row.id + ":" + row.updated_at} row={row} />
                ))}
              </ul>
            )}
          </div>
        </Disclosure>
      </CardBody>
    </Card>
  );
}
