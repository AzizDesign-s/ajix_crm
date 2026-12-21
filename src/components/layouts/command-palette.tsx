"use client";

import { Command } from "cmdk";
import { Building2, FileText, Handshake, Magnet, Plus, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import type { NavGroup } from "@/config/navigation";
import { globalSearch, type SearchResults } from "@/features/shell/actions";
import { useUiStore } from "@/stores/ui";
import { searchPlatformRecordsPreview } from "@/features/platform/platform-record-search-actions";
import {
  platformSearchCopy,
  platformSearchListHref,
  platformSearchQuery,
} from "@/features/platform/platform-record-search";
import type { PlatformRecordGroup } from "@/features/platform/platform-record-search-read";
import { NavIcon } from "./nav-icon";

export type QuickCreateItem = { key: string; label: string; href: string };

const ENTITY_META = {
  leads: { icon: Magnet, path: "/app/leads" },
  contacts: { icon: UserRound, path: "/app/contacts" },
  companies: { icon: Building2, path: "/app/companies" },
  deals: { icon: Handshake, path: "/app/deals" },
  quotations: { icon: FileText, path: "/app/quotations" },
} as const;

const GO_SHORTCUTS: Record<string, string> = {
  d: "/app",
  l: "/app/leads",
  c: "/app/contacts",
  o: "/app/deals",
  q: "/app/quotations",
  a: "/app/activities",
};

export function CommandPalette({
  nav,
  quickCreate,
  navigationOnly = false,
}: {
  nav: NavGroup[];
  quickCreate: QuickCreateItem[];
  navigationOnly?: boolean;
}) {
  const t = useTranslations("nav");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const open = useUiStore((s) => s.commandOpen);
  const setOpen = useUiStore((s) => s.setCommandOpen);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const pc = platformSearchCopy(locale);
  const searchLabel = navigationOnly ? pc.search : t("searchPlaceholder");
  const searchInput = platformSearchQuery({ q: query });
  const platformTerm = navigationOnly && open && searchInput.pattern ? searchInput.input : "";
  const [platformPreview, setPlatformPreview] = useState<{
    term: string;
    groups: PlatformRecordGroup[];
    failed?: boolean;
  }>();
  const preview = platformTerm && platformPreview?.term === platformTerm ? platformPreview : null;
  const lastKey = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!useUiStore.getState().commandOpen);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const now = Date.now();
      if (!navigationOnly && lastKey.current?.key === "g" && now - lastKey.current.at < 800 && GO_SHORTCUTS[e.key]) {
        e.preventDefault();
        router.push(`/${locale}${GO_SHORTCUTS[e.key]}`);
        lastKey.current = null;
        return;
      }
      lastKey.current = { key: e.key, at: now };
      if (e.key === "/") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locale, navigationOnly, router, setOpen]);

  useEffect(() => {
    if (navigationOnly || query.trim().length < 2) return;
    const handle = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await globalSearch(query));
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [navigationOnly, query]);

  useEffect(() => {
    if (!platformTerm) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const groups = await searchPlatformRecordsPreview(platformTerm);
        if (!cancelled) setPlatformPreview({ term: platformTerm, groups });
      } catch {
        if (!cancelled) setPlatformPreview({ term: platformTerm, groups: [], failed: true });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [platformTerm]);

  const go = (href: string) => {
    setOpen(false);
    setQuery("");
    setPlatformPreview(undefined);
    router.push(`/${locale}${href}`);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) setPlatformPreview(undefined);
        setOpen(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-fade-in" />
        <Dialog.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface-elevated shadow-lg data-[state=open]:animate-slide-up">
          <Dialog.Title className="sr-only">{searchLabel}</Dialog.Title>
          <Dialog.Description className="sr-only">{searchLabel}</Dialog.Description>
          <Command shouldFilter={navigationOnly} label={searchLabel} className="flex flex-col">
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder={searchLabel}
              className="h-12 border-b border-border bg-transparent px-4 text-sm outline-none placeholder:text-subtle"
            />
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              {loading ? (
                <Command.Loading>
                  <p className="px-3 py-2 text-xs text-muted">{tc("loading")}</p>
                </Command.Loading>
              ) : null}
              {platformTerm ? (
                <>
                  {!preview ? (
                    <p role="status" className="px-3 py-2 text-sm text-muted">
                      {tc("loading")}
                    </p>
                  ) : null}
                  {preview?.groups.map((group) =>
                    group.rows.length ? (
                      <Command.Group
                        forceMount
                        key={group.key}
                        heading={pc[group.key]}
                        className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                      >
                        {group.rows.map((row) => (
                          <Command.Item
                            forceMount
                            key={row.id}
                            value={"record-" + group.key + "-" + row.id}
                            onSelect={() => go(row.href)}
                            className="flex min-w-0 cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                          >
                            <FileText aria-hidden className="size-4 shrink-0 text-muted" />
                            <bdi className="truncate">{row.label}</bdi>
                          </Command.Item>
                        ))}
                      </Command.Group>
                    ) : null,
                  )}
                  {preview?.failed || preview?.groups.some((group) => group.error) ? (
                    <p role="status" className="px-3 py-2 text-sm text-muted">
                      {pc.unavailable}
                    </p>
                  ) : preview && !preview.groups.some((group) => group.rows.length) ? (
                    <p role="status" className="px-3 py-2 text-sm text-muted">
                      {pc.noMatches}
                    </p>
                  ) : null}
                  <Command.Item
                    forceMount
                    value="all-platform-record-results"
                    onSelect={() => go(platformSearchListHref(platformTerm))}
                    className="cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-primary data-[selected=true]:bg-surface-muted"
                  >
                    {pc.all}
                  </Command.Item>
                </>
              ) : null}
              {navigationOnly && !platformTerm ? (
                <Command.Empty className="px-3 py-6 text-center text-sm text-muted">{tc("noResults")}</Command.Empty>
              ) : null}
              {!navigationOnly && results && query.trim().length >= 2 ? (
                <>
                  {(Object.keys(ENTITY_META) as (keyof typeof ENTITY_META)[]).map((key) =>
                    results[key]?.length ? (
                      <Command.Group
                        key={key}
                        heading={t(key)}
                        className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                      >
                        {results[key].map((r) => {
                          const Icon = ENTITY_META[key].icon;
                          return (
                            <Command.Item
                              key={r.id}
                              value={`${key}-${r.id}`}
                              onSelect={() => go(`${ENTITY_META[key].path}/${r.id}`)}
                              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                            >
                              <Icon className="size-4 text-muted" />
                              <span className="truncate">{r.label}</span>
                              {r.sublabel ? (
                                <span className="ms-auto truncate text-xs text-muted">{r.sublabel}</span>
                              ) : null}
                            </Command.Item>
                          );
                        })}
                      </Command.Group>
                    ) : null,
                  )}
                  {Object.values(results).every((v) => !v?.length) ? (
                    <Command.Empty className="px-3 py-6 text-center text-sm text-muted">
                      {tc("noResults")}
                    </Command.Empty>
                  ) : null}
                </>
              ) : (
                <>
                  <Command.Group
                    heading={t("quickCreate")}
                    className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                  >
                    {quickCreate.map((q) => (
                      <Command.Item
                        key={q.key}
                        value={`new-${q.key}`}
                        onSelect={() => go(q.href)}
                        className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                      >
                        <Plus className="size-4 text-muted" />
                        {q.label}
                      </Command.Item>
                    ))}
                  </Command.Group>
                  {nav.map((group) => (
                    <Command.Group
                      key={group.key}
                      heading={t(group.labelKey)}
                      className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                    >
                      {group.items.map((item) => (
                        <Command.Item
                          key={item.key}
                          value={navigationOnly ? `${t(item.labelKey)} ${item.href}` : `nav-${item.key}`}
                          onSelect={() => go(item.href)}
                          className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                        >
                          <NavIcon name={item.icon} className="size-4 text-muted" />
                          {t(item.labelKey)}
                        </Command.Item>
                      ))}
                    </Command.Group>
                  ))}
                </>
              )}
            </Command.List>
            {!navigationOnly ? (
              <div className="flex items-center gap-3 border-t border-border px-4 py-2 text-2xs text-muted">
                <span>
                  <kbd className="rounded border border-border px-1">↑↓</kbd> navigate
                </span>
                <span>
                  <kbd className="rounded border border-border px-1">↵</kbd> open
                </span>
                <span>
                  <kbd className="rounded border border-border px-1">g</kbd> then{" "}
                  <kbd className="rounded border border-border px-1">l</kbd>/
                  <kbd className="rounded border border-border px-1">o</kbd>/
                  <kbd className="rounded border border-border px-1">q</kbd> go to leads/deals/quotes
                </span>
              </div>
            ) : null}
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
