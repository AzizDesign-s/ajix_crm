"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ExportMatchingRecords } from "./export-matching-records";
import { pendingListQuery, rememberListQuery, settleListQuery } from "./pending-list-query";
import { SearchInput } from "@/components/ui/input";
import type { Option } from "@/components/ui/select";
import { ToolbarActiveFilters } from "./toolbar-active-filters";
import { changeToolbarFilters, type GroupedToolbarFilter } from "./toolbar-active-filters-model";

export type FilterSpec = { key: string; label: string; options: Option[] };

export function TableToolbar({
  filters = [],
  filterGroups = [],
  exportHref,
  exportCount,
  children,
  searchable = true,
}: {
  filters?: FilterSpec[];
  filterGroups?: readonly GroupedToolbarFilter[];
  exportHref?: string;
  exportCount?: number;
  children?: ReactNode;
  searchable?: boolean;
}) {
  const t = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const address = params.toString();
  useEffect(() => settleListQuery, [address]);
  const setFilter = (key: string, value: string) => {
    const current = params.toString();
    const next = changeToolbarFilters(pendingListQuery(pathname, current), [[key, value]]);
    rememberListQuery(pathname, current, next);
    router.push(pathname + "?" + next, { scroll: false });
  };

  return (
    <div className="space-y-3 border-b border-border px-4 py-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {searchable ? <ToolbarSearch initial={query} /> : null}
        {filters.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("filters")}>
            <SlidersHorizontal className="hidden size-4 text-muted sm:block" aria-hidden />
            {filters.map((f) => (
              <select
                key={f.key}
                value={params.get(f.key) ?? ""}
                onChange={(e) => setFilter(f.key, e.target.value)}
                aria-label={f.label}
                className="h-8 max-w-44 rounded-md border border-border-strong bg-surface px-2 text-xs data-[active=true]:border-primary data-[active=true]:bg-primary-soft"
                data-active={Boolean(params.get(f.key))}
              >
                <option value="">{f.label}</option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 lg:ms-auto">
          {children}
          {exportHref && exportCount !== undefined ? (
            <ExportMatchingRecords href={exportHref} count={exportCount} />
          ) : null}
        </div>
      </div>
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
      className="w-full lg:max-w-xs"
      placeholder={t("searchPlaceholder")}
      value={q}
      onChange={(event) => setQ(event.target.value)}
      onClear={() => setQ("")}
      aria-label={t("search")}
    />
  );
}
