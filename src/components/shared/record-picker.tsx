"use client";

import { Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { globalSearch } from "@/features/shell/actions";

const groups = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  quotation: "quotations",
  product: "products",
} as const;
export type PickedKind = keyof typeof groups;
export type PickedRecord = { kind: PickedKind; id: string; label: string };

/** Finds one customer record by name. Only records the signed-in person may read are ever returned. */
export function RecordPicker({
  kinds,
  value,
  onChange,
  label,
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: {
  kinds: readonly PickedKind[];
  value: PickedRecord | null;
  onChange: (value: PickedRecord | null) => void;
  label: string;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const t = useTranslations("recordPicker");
  const nav = useTranslations("nav");
  const locale = useLocale();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ term: string; rows: PickedRecord[] } | null>(null);
  const term = query.trim();
  const wanted = kinds.join(" ");
  useEffect(() => {
    if (term.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const results = await globalSearch(term, locale).catch(() => null);
      if (cancelled) return;
      setFound({
        term,
        rows: (wanted.split(" ") as PickedKind[]).flatMap((kind) =>
          (results?.[groups[kind]] ?? []).slice(0, 5).map((row) => ({ kind, id: row.id, label: row.label })),
        ),
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term, locale, wanted]);

  if (value)
    return (
      <div className="flex min-h-10 items-center justify-between gap-2 rounded-md border border-border bg-surface-muted px-3 text-sm">
        <span className="min-w-0 truncate">
          <bdi className="font-medium">{value.label}</bdi>{" "}
          <span className="text-muted">· {nav(groups[value.kind])}</span>
        </span>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("clear", { name: value.label })}
          onClick={() => {
            onChange(null);
            setQuery("");
          }}
        >
          <X />
        </Button>
      </div>
    );
  const rows = found?.term === term ? found.rows : null;
  return (
    <div>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        />
        <Input
          id={id}
          className="ps-9"
          type="search"
          autoComplete="off"
          maxLength={80}
          placeholder={t("placeholder")}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-controls={listId}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // Enter must look for the record, not send the form around it.
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        />
      </div>
      {term.length >= 2 ? (
        rows?.length ? (
          <ul id={listId} aria-label={label} className="mt-2 max-h-52 overflow-auto rounded-md border border-border">
            {rows.map((row) => (
              <li key={row.kind + row.id}>
                <button
                  type="button"
                  className="flex min-h-10 w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-surface-muted focus-visible:bg-surface-muted"
                  onClick={() => onChange(row)}
                >
                  <bdi className="min-w-0 truncate">{row.label}</bdi>
                  <span className="shrink-0 text-xs text-muted">{nav(groups[row.kind])}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p id={listId} role="status" className="mt-2 text-xs text-muted">
            {rows ? t("none") : t("searching")}
          </p>
        )
      ) : null}
    </div>
  );
}
