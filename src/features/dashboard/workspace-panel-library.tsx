"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

export type LibraryPanel = { id: string; label: string; shown: boolean };

/** Every panel this person may use, with what it shows and whether it is on the dashboard. */
export function WorkspacePanelLibrary({
  panels,
  onToggle,
}: {
  panels: readonly LibraryPanel[];
  onToggle: (id: string, shown: boolean) => void;
}) {
  const t = useTranslations("panelLibrary");
  const [search, setSearch] = useState("");
  const words = search.trim().toLocaleLowerCase();
  const about = (id: string) => t(`about.${id as "pipeline"}`);
  const found = panels.filter(({ id, label }) => (label + " " + about(id)).toLocaleLowerCase().includes(words));
  return (
    <div className="space-y-2">
      <FormField label={t("search")}>
        <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </FormField>
      <p role="status" className="text-xs text-muted">
        {found.length ? t("found", { count: found.length }) : t("none")}
      </p>
      <ul className="max-h-72 space-y-2 overflow-auto" aria-label={t("title")}>
        {found.map(({ id, label, shown }) => (
          <li key={id} className="flex items-start justify-between gap-3 rounded-md border border-border p-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted">{about(id)}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant={shown ? "ghost" : "outline"}
              aria-label={t(shown ? "removeName" : "addName", { name: label })}
              onClick={() => onToggle(id, !shown)}
            >
              {shown ? <Minus aria-hidden /> : <Plus aria-hidden />}
              {t(shown ? "remove" : "add")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
