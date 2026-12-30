"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ExportMatchingRecords } from "./export-matching-records";
import { pendingListQuery, rememberListQuery, settleListQuery } from "./pending-list-query";
import { SearchInput } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FilterSelect, type Option } from "@/components/ui/select";
import { ToolbarActiveFilters } from "./toolbar-active-filters";
import { changeToolbarFilters, type GroupedToolbarFilter } from "./toolbar-active-filters-model";

export type FilterSpec = { key: string; label: string; options: Option[] };

/** Choosing a filter reloads the list and this toolbar with it; the panel the reader opened should stay open. */
const openPanel: { path: string | null } = { path: null };

export function TableToolbar({
  filters = [],
  filterGroups = [],
  exportHref,
  exportCount,
  children,
  moreFilters,
  searchable = true,
}: {
  filters?: FilterSpec[];
  filterGroups?: readonly GroupedToolbarFilter[];
  exportHref?: string;
  exportCount?: number;
  /** Actions about the whole list, such as saved views. */
  children?: ReactNode;
  /** Rarely used filters. They stay one click away, and their chips show while they are applied. */
  moreFilters?: ReactNode;
  searchable?: boolean;
}) {
  const t = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const address = params.toString();
  useEffect(() => settleListQuery, [address]);
  const panelId = useId();
  const shown = filters.slice(0, 3);
  const rest = filters.slice(3);
  const [expanded, setExpanded] = useState(() => openPanel.path === pathname || rest.some((f) => params.get(f.key)));
  const more = rest.length > 0 || Boolean(moreFilters);
  const select = (f: FilterSpec) => (
    <FilterSelect
      key={f.key}
      value={params.get(f.key) ?? ""}
      onChange={(e) => setFilter(f.key, e.target.value)}
      aria-label={f.label}
      data-active={Boolean(params.get(f.key))}
    >
      <option value="">{f.label}</option>
      {f.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </FilterSelect>
  );
  const setFilter = (key: string, value: string) => {
    const current = params.toString();
    const next = changeToolbarFilters(pendingListQuery(pathname, current), [[key, value]]);
    rememberListQuery(pathname, current, next);
    router.push(pathname + "?" + next, { scroll: false });
  };

  return (
    <div className="space-y-2.5 px-4 pt-3 pb-2">
      <div className="flex flex-wrap items-center gap-2">
        {searchable ? <ToolbarSearch initial={query} /> : null}
        {shown.length > 0 ? (
          <div className="hidden flex-wrap items-center gap-2 md:flex" role="group" aria-label={t("filters")}>
            {shown.map(select)}
          </div>
        ) : null}
        {more || shown.length > 0 ? (
          <Button
            type="button"
            variant={expanded ? "secondary" : "outline"}
            size="sm"
            className={more ? undefined : "md:hidden"}
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => {
              openPanel.path = expanded ? null : pathname;
              setExpanded(!expanded);
            }}
          >
            <SlidersHorizontal aria-hidden />
            <span className="md:hidden">{t("filters")}</span>
            <span className="hidden md:inline">{t("moreFilters")}</span>
          </Button>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 md:ms-auto">
          {children}
          {exportHref && exportCount !== undefined ? (
            <ExportMatchingRecords href={exportHref} count={exportCount} />
          ) : null}
        </div>
      </div>
      {expanded ? (
        <div
          id={panelId}
          role="group"
          aria-label={t("moreFilters")}
          className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-muted p-3"
        >
          <div className="contents md:hidden">{shown.map(select)}</div>
          {rest.map(select)}
          {moreFilters}
        </div>
      ) : null}
      <ToolbarActiveFilters filters={filters} groups={filterGroups} searchable={searchable} />
    </div>
  );
}

function ToolbarSearch({ initial }: { initial: string }) {
  const t = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [draft, setDraft] = useState({ base: initial, value: initial });
  if (draft.base !== initial) setDraft({ base: initial, value: initial });
  const q = draft.base === initial ? draft.value : initial;
  const setQ = (value: string) => setDraft({ base: initial, value });
  const serialized = params.toString();
  useEffect(() => {
    if (q.trim() === initial) return;
    const id = window.setTimeout(() => {
      const next = changeToolbarFilters(pendingListQuery(pathname, serialized), [["q", q.trim()]]);
      rememberListQuery(pathname, serialized, next);
      router.replace(pathname + "?" + next, { scroll: false });
    }, 300);
    return () => window.clearTimeout(id);
  }, [initial, pathname, q, router, serialized]);
  return (
    <SearchInput
      className="w-full min-w-0 max-md:basis-full md:w-56 2xl:w-72"
      placeholder={t("searchPlaceholder")}
      value={q}
      onChange={(event) => setQ(event.target.value)}
      onClear={() => setQ("")}
      aria-label={t("search")}
    />
  );
}
