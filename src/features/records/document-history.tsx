"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useFormatLocale } from "@/components/format-locale";
import { formatDateTime } from "@/lib/utils";
import { readDocumentHistory } from "./workspace-document-metadata-actions";
import type { DocumentHistory } from "./workspace-document-metadata-model";

export function DocumentHistoryList({ workspaceId, attachmentId }: { workspaceId: string; attachmentId: string }) {
  const t = useTranslations("workspaceDocumentMetadata");
  const tc = useTranslations("common");
  const locale = useFormatLocale();
  const [state, setState] = useState<{ rows: DocumentHistory } | { error: string } | null>(null);
  useEffect(() => {
    let current = true;
    readDocumentHistory({ workspaceId, attachmentId })
      .then((result) => {
        if (current) setState(result.ok ? { rows: result.data } : { error: result.error });
      })
      .catch(() => {
        if (current) setState({ error: t("historyUnavailable") });
      });
    return () => {
      current = false;
    };
  }, [attachmentId, t, workspaceId]);
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label={t("history")}>
      <h3 className="text-sm font-medium">{t("history")}</h3>
      {!state ? (
        <p role="status" className="text-xs text-muted">
          {tc("loading")}
        </p>
      ) : "error" in state ? (
        <p className="text-xs text-muted">{state.error}</p>
      ) : (
        <ol className="space-y-1.5 text-xs">
          {state.rows.map((row, index) => (
            <li key={index} className="flex flex-wrap justify-between gap-2">
              <span>
                {t(`historyAction.${row.action}`)}
                {row.actor ? ` · ${row.actor}` : ""}
              </span>
              <time className="text-muted" dateTime={row.at}>
                {formatDateTime(row.at, locale)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
