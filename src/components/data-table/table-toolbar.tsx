"use client";

import { Download, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/input";
import type { Option } from "@/components/ui/select";

export type FilterSpec = { key: string; label: string; options: Option[] };

export function TableToolbar({
  filters = [],
  exportHref,
  children,
  searchable = true,
}: {
  filters?: FilterSpec[];
  exportHref?: string;
  children?: ReactNode;
  searchable?: boolean;
}) {
  const t = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const handle = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (q) next.set("q", q);
      else next.delete("q");
      next.set("page", "1");
      router.replace(`${pathname}?${next.toString()}`);
    }, 300);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.set("page", "1");
    router.push(`${pathname}?${next.toString()}`);
  };

  const active = filters.filter((f) => params.get(f.key));

  return (
    <div className="flex flex-col gap-3 border-b border-border px-4 py-3 lg:flex-row lg:items-center">
      {searchable ? (
        <SearchInput
          className="w-full lg:max-w-xs"
          placeholder={t("searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onClear={() => setQ("")}
          aria-label={t("search")}
        />
      ) : null}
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
          {active.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = new URLSearchParams(params.toString());
                for (const f of filters) next.delete(f.key);
                router.push(`${pathname}?${next.toString()}`);
              }}
            >
              <X />
              {t("clearFilters")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 lg:ms-auto">
        {children}
        {exportHref ? (
          <a
            href={`${exportHref}${exportHref.includes("?") ? "&" : "?"}${params.toString()}`}
            className={buttonClass("outline", "sm")}
          >
            <Download />
            {t("export")}
          </a>
        ) : null}
      </div>
    </div>
  );
}
