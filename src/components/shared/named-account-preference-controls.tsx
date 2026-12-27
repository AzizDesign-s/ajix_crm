"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { namedViewLimit, type NamedAccountViewItem } from "@/components/data-table/workspace-named-views-model";

export type NamedAccountPreferenceRequest =
  | { kind: "list" }
  | { kind: "load" | "delete"; id: string }
  | { kind: "save"; name: string; view: string }
  | { kind: "rename" | "duplicate"; id: string; expectedName: string; name: string };
export type NamedAccountPreferenceFailure = "unavailable" | "name" | "duplicate" | "limit" | "conflict";
export type NamedAccountPreferenceResult<T> =
  { status: "ok"; rows?: NamedAccountViewItem[]; view?: T } | { status: NamedAccountPreferenceFailure };
export type NamedAccountPreferenceManager<T> = (
  scope: string,
  request: NamedAccountPreferenceRequest,
) => Promise<NamedAccountPreferenceResult<T>>;
type Editor = { kind: "save" } | { kind: "rename" | "duplicate" | "delete"; row: NamedAccountViewItem };

export function NamedAccountPreferenceControls<T extends object>({
  scope,
  current,
  onApply,
  onLoaded,
  manage,
  namespace,
}: {
  scope: string;
  current: T;
  onApply: (view: T) => void;
  onLoaded?: () => void;
  manage: NamedAccountPreferenceManager<T>;
  namespace: "workspaceNamedAccountViews" | "workspaceNamedAccountDashboards";
}) {
  const t = useTranslations(namespace);
  const id = useId();
  const generation = useRef(0);
  const [rows, setRows] = useState<NamedAccountViewItem[]>();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [failure, setFailure] = useState<"unavailable" | "name" | "duplicate" | "limit" | "conflict" | null>(null);
  const [feedback, setFeedback] = useState<"saved" | "deleted" | "renamed" | "duplicated" | "loaded" | null>(null);
  useEffect(() => {
    const ticket = ++generation.current;
    void manage(scope, { kind: "list" }).then(
      (result) => {
        if (generation.current !== ticket) return;
        if (result.status === "ok" && "rows" in result) setRows(result.rows);
        else setFailure("unavailable");
      },
      () => {
        if (generation.current === ticket) setFailure("unavailable");
      },
    );
    return () => {
      generation.current += 1;
    };
  }, [scope, manage]);

  function edit(next: Editor | null) {
    setEditor(next);
    setName(next?.kind === "rename" ? next.row.name : "");
    setFailure(null);
    setFeedback(null);
  }

  function handle(operation: "save" | "delete" | "load" | "rename" | "duplicate", row?: NamedAccountViewItem) {
    const locationOnRequest = window.location.pathname + window.location.search;
    const ticket = generation.current;
    const alive = () => generation.current === ticket;
    if (operation !== "save" && !row) return;
    setFailure(null);
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await manage(
          scope,
          operation === "save"
            ? { kind: "save", name, view: JSON.stringify(current) }
            : operation === "rename" || operation === "duplicate"
              ? { kind: operation, id: row!.id, expectedName: row!.name, name }
              : { kind: operation, id: row!.id },
        );
        if (!alive()) return;
        if (result.status !== "ok") {
          setFailure(result.status);
          if (result.status === "conflict") {
            setEditor(null);
            setName("");
            const latest = await manage(scope, { kind: "list" });
            if (alive()) setRows(latest.status === "ok" ? latest.rows : undefined);
          }
          return;
        }
        if (operation === "load") {
          if (
            "view" in result &&
            result.view &&
            locationOnRequest === window.location.pathname + window.location.search
          ) {
            onApply(result.view);
            setFeedback("loaded");
            onLoaded?.();
          }
          return;
        }
        setEditor(null);
        setName("");
        const refreshed = await manage(scope, { kind: "list" });
        if (!alive()) return;
        if (refreshed.status === "ok" && "rows" in refreshed) setRows(refreshed.rows);
        else setRows(undefined);
        setFeedback(
          operation === "save"
            ? "saved"
            : operation === "rename"
              ? "renamed"
              : operation === "duplicate"
                ? "duplicated"
                : "deleted",
        );
      } catch {
        if (alive()) setFailure("unavailable");
      }
    });
  }

  return (
    <div className="space-y-3">
      {rows?.length ? (
        <ul className="max-h-64 space-y-2 overflow-y-auto">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2"
            >
              <span dir="auto" className="min-w-0 text-sm font-medium break-words">
                {row.name}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {!row.available ? <span className="text-xs text-muted">{t("restricted")}</span> : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending || !row.available}
                  onClick={() => handle("load", row)}
                >
                  {t("load")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending || !row.available}
                  onClick={() => edit({ kind: "rename", row })}
                >
                  {t("rename")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending || !row.available || rows.length >= namedViewLimit}
                  onClick={() => edit({ kind: "duplicate", row })}
                >
                  {t("copy")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => edit({ kind: "delete", row })}
                >
                  {t("delete")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : rows ? (
        <p className="text-sm text-muted">{t("empty")}</p>
      ) : !failure && !feedback ? (
        <p role="status" className="text-sm text-muted">
          {t("loading")}
        </p>
      ) : null}
      {editor ? (
        <form
          className="space-y-2 rounded-md border border-border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (editor.kind === "save") handle("save");
            else handle(editor.kind, editor.row);
          }}
        >
          {editor.kind !== "delete" ? (
            <>
              <label htmlFor={id} className="text-sm font-medium">
                {t(editor.kind === "duplicate" ? "copyName" : "label")}
              </label>
              <Input
                id={id}
                dir="auto"
                required
                maxLength={40}
                value={name}
                disabled={pending}
                aria-describedby={id + "-hint"}
                onChange={(event) => {
                  setName(event.target.value);
                  setFailure(null);
                }}
              />
              <p id={id + "-hint"} className="text-xs text-muted">
                {t("nameHint")}
              </p>
            </>
          ) : (
            <p className="text-sm">
              {t("confirmDelete")} <bdi>{editor.row.name}</bdi>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => edit(null)}>
              {t("cancel")}
            </Button>
            <Button type="submit" size="sm" variant={editor.kind === "delete" ? "danger" : "primary"} loading={pending}>
              {t(editor.kind === "rename" ? "rename" : editor.kind === "duplicate" ? "copy" : editor.kind)}
            </Button>
          </div>
        </form>
      ) : rows ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || rows.length >= namedViewLimit}
          onClick={() => edit({ kind: "save" })}
        >
          {t("new")}
        </Button>
      ) : null}
      {failure ? (
        <p role="alert" className="text-sm text-danger">
          {t(failure)}
        </p>
      ) : null}
      {feedback ? (
        <p role="status" className="text-sm">
          {t(feedback)}
        </p>
      ) : null}
    </div>
  );
}
