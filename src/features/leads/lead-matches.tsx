"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useFormatLocale } from "@/components/format-locale";
import { Alert } from "@/components/ui/feedback";
import { formatDate } from "@/lib/utils";
import { findLeadMatches } from "./actions";
import type { LeadMatch } from "./lead-match-model";
import { leadMatchTerms } from "./lead-match-model";

/** Says, while a new lead is being typed, that the same phone or email is already in the CRM. */
export function LeadMatches({ email, phone }: { email: string; phone: string }) {
  const t = useTranslations("leadMatches");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const terms = leadMatchTerms(email, phone);
  const key = JSON.stringify(terms);
  const [found, setFound] = useState<{ key: string; rows: LeadMatch[] }>({ key: "", rows: [] });
  useEffect(() => {
    const wanted = JSON.parse(key) as typeof terms;
    if (!wanted) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const rows = await findLeadMatches(wanted);
        if (live) setFound({ key, rows });
      } catch {
        // Offline: the check after saving still runs.
      }
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]);
  const rows = terms && found.key === key ? found.rows : [];
  return (
    <div aria-live="polite" className="empty:hidden sm:col-span-2">
      {rows.length ? (
        <Alert tone="warning" title={t("title")}>
          <ul className="mt-1 space-y-1">
            {rows.map((row) => (
              <li key={row.kind + row.id}>
                <a
                  href={`/${locale}/app/${row.kind === "lead" ? "leads" : "contacts"}/${row.id}`}
                  target="_blank"
                  rel="noopener"
                  className="font-medium text-foreground underline underline-offset-2"
                >
                  <bdi>{row.name}</bdi>
                </a>{" "}
                · {t(row.kind)} · {t(row.by_email ? "sameEmail" : "samePhone")} ·{" "}
                {formatDate(row.created_at, formatLocale)}
              </li>
            ))}
          </ul>
          <p className="mt-1.5">{t("help")}</p>
        </Alert>
      ) : null}
    </div>
  );
}
