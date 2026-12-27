"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import NextLink from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import {
  activeToolbarChips,
  clearToolbarChips,
  type GroupedToolbarFilter,
  type ToolbarFilter,
} from "./toolbar-active-filters-model";

export function ToolbarActiveFilters({
  filters = [],
  groups = [],
  searchable = true,
}: {
  filters?: readonly ToolbarFilter[];
  groups?: readonly GroupedToolbarFilter[];
  searchable?: boolean;
}) {
  const t = useTranslations("common");
  const copy = useTranslations("activeToolbarFilters");
  const path = usePathname();
  const params = useSearchParams();
  const active = activeToolbarChips(params, filters, searchable ? t("search") : undefined, groups);
  if (!active.length) return null;
  const title = copy("title", { count: active.length });
  const href = (chips: readonly { keys: readonly string[] }[]) =>
    path + "?" + clearToolbarChips(params.toString(), chips);
  return (
    <nav aria-label={title} className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-muted">{title}</span>
      <ul className="flex min-w-0 flex-wrap items-center gap-2">
        {active.map(({ key, label, value, available, keys }) => {
          const shown = available ? value : copy("unavailable");
          return (
            <li key={key} className="max-w-full min-w-0">
              <NextLink
                href={href([{ keys }])}
                scroll={false}
                prefetch={false}
                aria-label={copy("remove", { label, value: shown })}
                className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-md border border-border bg-surface-muted px-2.5 py-1.5 text-xs hover:border-primary hover:text-primary"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-medium">{label}: </span>
                  <bdi>{shown}</bdi>
                </span>
                <X className="size-3.5 shrink-0" aria-hidden />
              </NextLink>
            </li>
          );
        })}
      </ul>
      <NextLink href={href(active)} scroll={false} prefetch={false} className={buttonClass("ghost", "sm")}>
        {t("clearFilters")}
      </NextLink>
    </nav>
  );
}
