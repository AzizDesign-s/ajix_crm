"use client";

import { workspaceHelpSearchHref, workspaceHelpSearchLabel } from "@/features/support/workspace-help-search-model";

import { Command } from "cmdk";
import { requestUnsavedNavigation } from "@/components/forms/unsaved-navigation-request";
import { useTheme } from "@/components/theme-runtime";
import { navigateToDocumentLocale } from "@/i18n/document-locale";
import {
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardList,
  FileText,
  Handshake,
  Magnet,
  Package,
  Plus,
  UserRound,
  Users,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import type { NavGroup } from "@/config/navigation";
import {
  globalSearch,
  loadWorkspaceBookmarks,
  clearWorkspaceRecentRecords,
  type SearchResults,
  type WorkspaceBookmarkSnapshot,
} from "@/features/shell/actions";
import { useUiStore } from "@/stores/ui";
import { searchPlatformRecordsPreview } from "@/features/platform/platform-record-search-actions";
import {
  platformSearchCopy,
  platformSearchListHref,
  platformSearchQuery,
} from "@/features/platform/platform-record-search";
import type { PlatformRecordGroup } from "@/features/platform/platform-record-search-read";
import type { SettingsSearchEntry } from "@/features/settings/settings-sections";
import { searchWords, type SearchPage } from "@/features/shell/search-pages-model";
import { settingsPart } from "@/features/settings/settings-parts";
import { NavIcon } from "./nav-icon";
import { useReturnFocus } from "@/components/ui/return-focus";
import { availableGoShortcuts, shortcutIntent } from "./command-shortcuts-model";
import { Switch } from "@/components/ui/controls";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { toast } from "sonner";
import { highlightSearchParts } from "./search-highlights";
import { workspaceRecordSearchStatus } from "./workspace-record-search-status";

function MatchText({ label, query }: { label: string; query: string }) {
  return (
    <>
      {highlightSearchParts(label, query).map((part, index) =>
        part.matched ? (
          <mark key={index} className="rounded-sm bg-primary-soft text-primary-soft-foreground">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}
export type QuickCreateItem = { key: string; label: string; href: string };

const ENTITY_META = {
  leads: { icon: Magnet, path: "/app/leads" },
  contacts: { icon: UserRound, path: "/app/contacts" },
  companies: { icon: Building2, path: "/app/companies" },
  deals: { icon: Handshake, path: "/app/deals" },
  quotations: { icon: FileText, path: "/app/quotations" },
  products: { icon: Package, path: "/app/products" },
  tasks: { icon: ClipboardList, path: "/app/activities" },
  activities: { icon: CalendarClock, path: "/app/activities" },
  employees: { icon: Users, path: "/app/team" },
  documents: { icon: FileText, path: "/app/documents" },
  helpArticles: { icon: BookOpen, path: "/app/help" },
} as const;

export function CommandPalette({
  nav,
  quickCreate,
  navigationOnly = false,
  workspaceChoices = [],
  switchWorkspace,
  settingsEntries = [],
  pages = [],
}: {
  nav: NavGroup[];
  quickCreate: QuickCreateItem[];
  navigationOnly?: boolean;
  workspaceChoices?: { id: string; name: string; role: string }[];
  switchWorkspace?: (id: string) => void;
  settingsEntries?: SettingsSearchEntry[];
  pages?: SearchPage[];
}) {
  const t = useTranslations("nav");
  const returnFocus = useReturnFocus();
  const settingsCopy = useTranslations("settings");
  const shortcutHelp = useUiStore((s) => s.shortcutHelp);
  const ct = useTranslations("palettePreferences");
  const themes = useTranslations("profile.themes");
  const { setTheme } = useTheme();
  const tc = useTranslations("common");
  const shortcutsCopy = useTranslations("commandShortcuts");
  const tasksCopy = useTranslations("activityTaskView");
  const locale = useLocale();
  const router = useRouter();
  const open = useUiStore((s) => s.commandOpen);
  const setOpen = useUiStore((s) => s.setCommandOpen);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [bookmarks, setBookmarks] = useState<WorkspaceBookmarkSnapshot | null>(null);
  const [recordPreview, setRecordPreview] = useState<{ term: string; locale: string; results: SearchResults | null }>();
  const workspaceTerm = !navigationOnly && open && query.trim().length >= 2 ? query.trim() : "";
  const results =
    workspaceTerm && recordPreview?.term === workspaceTerm && recordPreview.locale === locale
      ? recordPreview.results
      : null;
  const loading = !!workspaceTerm && (recordPreview?.term !== workspaceTerm || recordPreview?.locale !== locale);
  const searchStatus = workspaceRecordSearchStatus(workspaceTerm, loading, results);
  const suggestionCopy = useTranslations("searchSuggestions");
  const recordCopy = useTranslations("workspaceRecordSearchFeedback");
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
  const previousG = useRef<number | null>(null);
  const printableEnabled = useUiStore((s) => s.printableShortcuts);
  const setPrintableEnabled = useUiStore((s) => s.setPrintableShortcuts);
  const shortcuts = availableGoShortcuts(nav, navigationOnly);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      const interactionFocused =
        target instanceof HTMLElement &&
        !!target.closest(
          'input, textarea, select, button, a, [contenteditable], [role="dialog"], [role="combobox"], [role="textbox"]',
        );
      const intent = shortcutIntent(e, {
        printableEnabled: useUiStore.getState().printableShortcuts,
        interactionFocused,
        paletteOpen: useUiStore.getState().commandOpen,
        previousGAt: previousG.current,
        now: Date.now(),
        shortcuts: availableGoShortcuts(nav, navigationOnly),
      });
      if (intent.kind === "ignore") {
        previousG.current = null;
        return;
      }
      if (intent.kind === "prefix") {
        previousG.current = Date.now();
        return;
      }
      previousG.current = null;
      if (intent.kind === "clear") return;
      if (
        intent.kind === "toggle" &&
        !useUiStore.getState().commandOpen &&
        target instanceof HTMLElement &&
        target.closest('[role="dialog"]')
      )
        return;
      e.preventDefault();
      if (intent.kind === "toggle") {
        if (useUiStore.getState().commandOpen) {
          setQuery("");
          setRecordPreview(undefined);
          setBookmarks(null);
          setPlatformPreview(undefined);
          setOpen(false);
        } else setOpen(true);
      }
      if (intent.kind === "open") setOpen(true);
      if (intent.kind === "go") requestUnsavedNavigation(() => router.push(`/${locale}${intent.href}`));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locale, nav, navigationOnly, router, setOpen]);

  useEffect(() => {
    if (!workspaceTerm) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      try {
        const results = await globalSearch(workspaceTerm, locale);
        if (cancelled) return;
        setRecordPreview({ term: workspaceTerm, locale, results });
        const first = (Object.keys(ENTITY_META) as (keyof typeof ENTITY_META)[]).find((key) => results?.[key]?.length);
        // Results arrive after the pages were matched. When nothing else is highlighted, Enter opens the first one.
        if (first) setSelected((current) => current || `${first}-${results![first][0]!.id}`);
      } catch {
        if (!cancelled) setRecordPreview({ term: workspaceTerm, locale, results: null });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [workspaceTerm, locale]);

  useEffect(() => {
    if (!platformTerm) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const groups = await searchPlatformRecordsPreview(platformTerm);
        if (cancelled) return;
        setPlatformPreview({ term: platformTerm, groups });
        const first = groups.find((group) => group.rows.length);
        if (first) setSelected((current) => current || `record-${first.key}-${first.rows[0]!.id}`);
      } catch {
        if (!cancelled) setPlatformPreview({ term: platformTerm, groups: [], failed: true });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [platformTerm]);

  useEffect(() => {
    if (!open || navigationOnly || query.trim()) return;
    let cancelled = false;
    void loadWorkspaceBookmarks()
      .then((data) => {
        if (!cancelled) setBookmarks(data);
      })
      .catch(() => {
        if (!cancelled) setBookmarks(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, navigationOnly, query]);
  const closePalette = () => {
    setOpen(false);
    setQuery("");
    setPlatformPreview(undefined);
    setRecordPreview(undefined);
    setBookmarks(null);
  };
  const go = (href: string) => {
    closePalette();
    requestUnsavedNavigation(() => router.push(`/${locale}${href}`));
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPlatformPreview(undefined);
          setRecordPreview(undefined);
          setBookmarks(null);
          setQuery("");
        }
        setOpen(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] data-[state=open]:animate-fade-in" />
        <Dialog.Content
          {...returnFocus}
          className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface-elevated shadow-lg data-[state=open]:animate-dialog-in"
        >
          <Dialog.Title className="sr-only">{searchLabel}</Dialog.Title>
          <Dialog.Description className="sr-only">{searchLabel}</Dialog.Description>
          <Command
            label={searchLabel}
            className="flex flex-col"
            value={selected}
            onValueChange={setSelected}
            // Otherwise the library takes Ctrl+K for itself and the shortcut cannot close the search.
            vimBindings={false}
          >
            <Command.Input
              value={query}
              onValueChange={(value) => {
                setQuery(value);
                setBookmarks(null);
              }}
              placeholder={searchLabel}
              className="h-12 border-b border-border bg-transparent px-4 text-sm outline-none placeholder:text-subtle"
            />
            <Command.List className="max-h-[49dvh] overflow-y-auto p-2">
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
                            <bdi className="truncate">
                              <MatchText label={row.label} query={platformTerm} />
                              {row.detail ? (
                                <span className="block truncate text-xs text-muted">{row.detail}</span>
                              ) : null}
                            </bdi>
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
              {searchStatus === "failed" || searchStatus === "empty" ? (
                <p role="status" className="px-3 py-2 text-sm text-muted">
                  {recordCopy(searchStatus)}
                </p>
              ) : null}
              {(!navigationOnly && !workspaceTerm) || (navigationOnly && !platformTerm) ? (
                <Command.Empty className="px-3 py-6 text-center text-sm text-muted">{tc("noResults")}</Command.Empty>
              ) : null}
              {!navigationOnly && !query.trim() && bookmarks ? (
                <>
                  {(["suggested", "favorites", "recent"] as const).map((group) =>
                    bookmarks[group].length ? (
                      <Command.Group
                        key={group}
                        heading={t(group)}
                        className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                      >
                        {bookmarks[group].map((item) => {
                          const entity = (
                            {
                              lead: "leads",
                              contact: "contacts",
                              company: "companies",
                              deal: "deals",
                              quotation: "quotations",
                              product: "products",
                              activity: "tasks",
                            } as const
                          )[item.kind];
                          const Icon = ENTITY_META[entity].icon;
                          return (
                            <Command.Item
                              key={item.id}
                              value={group + "-" + item.kind + "-" + item.id}
                              onSelect={() => go(ENTITY_META[entity].path + "/" + item.id)}
                              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                            >
                              <Icon className="size-4 shrink-0 text-muted" />
                              <span className="min-w-0 flex-1 truncate">{item.label}</span>
                              <span className="text-xs text-muted">
                                {"reason" in item
                                  ? suggestionCopy(item.reason)
                                  : entity === "tasks"
                                    ? t("activities")
                                    : t(entity)}
                              </span>
                            </Command.Item>
                          );
                        })}
                      </Command.Group>
                    ) : null,
                  )}
                </>
              ) : null}
              {!navigationOnly && results ? (
                <>
                  {(Object.keys(ENTITY_META) as (keyof typeof ENTITY_META)[]).map((key) =>
                    results[key]?.length ? (
                      <Command.Group
                        forceMount
                        key={key}
                        heading={
                          key === "helpArticles"
                            ? workspaceHelpSearchLabel(locale)
                            : key === "tasks"
                              ? tasksCopy("tasks")
                              : key === "employees"
                                ? t("team")
                                : t(key)
                        }
                        className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                      >
                        {results[key].map((r) => {
                          const Icon = ENTITY_META[key].icon;
                          return (
                            <Command.Item
                              forceMount
                              key={r.id}
                              value={`${key}-${r.id}`}
                              onSelect={() =>
                                go(
                                  key === "helpArticles"
                                    ? workspaceHelpSearchHref(r.id)
                                    : key === "documents"
                                      ? "/app/documents?document=" + encodeURIComponent(r.id)
                                      : `${ENTITY_META[key].path}/${r.id}`,
                                )
                              }
                              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                            >
                              <Icon className="size-4 text-muted" />
                              <span className="truncate">
                                <MatchText label={r.label} query={workspaceTerm} />
                              </span>
                              {r.sublabel ? (
                                <span className="ms-auto truncate text-xs text-muted">
                                  <MatchText label={r.sublabel} query={workspaceTerm} />
                                </span>
                              ) : null}
                            </Command.Item>
                          );
                        })}
                      </Command.Group>
                    ) : null,
                  )}
                </>
              ) : null}
              <>
                <Command.Group
                  heading={ct("title")}
                  className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                >
                  {(["light", "dark", "system"] as const).map((mode) => (
                    <Command.Item
                      key={"theme-" + mode}
                      value={t("theme") + " " + themes(mode)}
                      onSelect={() => {
                        closePalette();
                        setTheme(mode);
                      }}
                      className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                    >
                      {ct("theme", { theme: themes(mode) })}
                    </Command.Item>
                  ))}
                  <Command.Item
                    value={t("language") + " English Arabic"}
                    onSelect={() => {
                      closePalette();
                      navigateToDocumentLocale(locale === "ar" ? "en" : "ar", "replace");
                    }}
                    className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                  >
                    {locale === "ar" ? ct("english") : ct("arabic")}
                  </Command.Item>
                  {!navigationOnly && switchWorkspace
                    ? workspaceChoices.map((org) => (
                        <Command.Item
                          key={"workspace-" + org.id}
                          value={t("switchOrg") + " " + org.name + " " + org.role + " " + org.id}
                          onSelect={() => {
                            closePalette();
                            switchWorkspace(org.id);
                          }}
                          className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                        >
                          <span className="truncate">{ct("workspace", { name: org.name })}</span>
                          <span className="ms-auto truncate text-xs text-muted">{org.role}</span>
                        </Command.Item>
                      ))
                    : null}
                </Command.Group>
                <Command.Group
                  heading={t("quickCreate")}
                  className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                >
                  {quickCreate.map((q) => (
                    <Command.Item
                      key={q.key}
                      value={q.key === "invite" ? `${q.label} ${q.key}` : `${tc("create")} ${q.label} ${q.key}`}
                      onSelect={() => go(q.href)}
                      className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                    >
                      <Plus className="size-4 text-muted" />
                      {q.key.startsWith("activity-") ? `${tc("create")} ${q.label}` : q.label}
                    </Command.Item>
                  ))}
                </Command.Group>
                {query.trim() && pages.length ? (
                  <Command.Group
                    heading={ct("pages")}
                    className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                  >
                    {pages.map((page) => (
                      <Command.Item
                        key={page.href}
                        value={`${page.label} ${page.area} ${page.href}`}
                        keywords={searchWords(page.href)}
                        onSelect={() => go(page.href)}
                        className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                      >
                        <FileText className="size-4 text-muted" />
                        <span className="truncate">{page.label}</span>
                        <span className="ms-auto shrink-0 text-xs text-muted">{page.area}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ) : null}
                {query.trim() && settingsEntries.length ? (
                  <Command.Group
                    heading={t("settings")}
                    className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                  >
                    {settingsEntries.map((entry) => (
                      <Command.Item
                        key={entry.section + entry.labelKey}
                        value={`${t("settings")} ${settingsCopy(entry.labelKey)} ${entry.section}`}
                        onSelect={() => go("/app/settings/" + entry.section + settingsPart(entry))}
                        className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                      >
                        <NavIcon name="settings" className="size-4 text-muted" />
                        {settingsCopy(entry.labelKey)}
                      </Command.Item>
                    ))}
                  </Command.Group>
                ) : null}
                {nav.map((group) => (
                  <Command.Group
                    key={group.key}
                    heading={t(group.labelKey)}
                    className="mb-1 text-xs text-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
                  >
                    {group.items
                      .flatMap((item) =>
                        !navigationOnly &&
                        item.href === "/app/activities" &&
                        !nav.some((g) => g.items.some((i) => i.href === "/app/activities?view=tasks"))
                          ? [item, { ...item, key: "myTasks", href: "/app/activities?view=tasks" }]
                          : [item],
                      )
                      .map((item) => (
                        <Command.Item
                          key={item.key}
                          value={`${item.key === "myTasks" ? tasksCopy("tasks") : t(item.labelKey)} ${item.href}`}
                          keywords={searchWords(item.href)}
                          onSelect={() => go(item.href)}
                          className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm text-foreground data-[selected=true]:bg-surface-muted"
                        >
                          <NavIcon name={item.icon} className="size-4 text-muted" />
                          {item.key === "myTasks" ? tasksCopy("tasks") : t(item.labelKey)}
                        </Command.Item>
                      ))}
                  </Command.Group>
                ))}
              </>
            </Command.List>
          </Command>
          {!navigationOnly && !query.trim() && bookmarks ? (
            <div className="flex justify-end border-t border-border px-4 py-2">
              <ConfirmDialog
                key={bookmarks.workspaceId}
                trigger={
                  <Button variant="ghost" size="sm">
                    {recordCopy("clearRecent")}
                  </Button>
                }
                title={recordCopy("clearRecent")}
                body={recordCopy("clearRecentBody")}
                confirmLabel={recordCopy("clearRecentConfirm")}
                cancelLabel={tc("cancel")}
                destructive
                onConfirm={async () => {
                  const workspaceId = bookmarks.workspaceId;
                  try {
                    const result = await clearWorkspaceRecentRecords(workspaceId);
                    if (!result.ok) {
                      toast.error(recordCopy("clearRecentFailed"));
                      return false;
                    }
                    setBookmarks((current) =>
                      current?.workspaceId === workspaceId ? { ...current, recent: [] } : current,
                    );
                    toast.success(recordCopy("clearRecentDone"));
                    return true;
                  } catch {
                    toast.error(recordCopy("clearRecentFailed"));
                    return false;
                  }
                }}
              />
            </div>
          ) : null}
          <details open={shortcutHelp || undefined} className="border-t border-border px-4 py-2 text-xs text-muted">
            <summary className="cursor-pointer font-medium text-foreground">{shortcutsCopy("title")}</summary>
            <div className="mt-2 max-h-[20dvh] space-y-3 overflow-auto pb-1">
              <ul className="space-y-1">
                <li>
                  <kbd dir="ltr" className="rounded border border-border px-1">
                    Ctrl / ⌘ + K
                  </kbd>{" "}
                  {shortcutsCopy("open")}
                </li>
                <li>
                  <kbd dir="ltr" className="rounded border border-border px-1">
                    ↑ / ↓
                  </kbd>{" "}
                  {shortcutsCopy("navigate")}
                </li>
                <li>
                  <kbd dir="ltr" className="rounded border border-border px-1">
                    Enter
                  </kbd>{" "}
                  {shortcutsCopy("select")}
                </li>
                <li>
                  <kbd dir="ltr" className="rounded border border-border px-1">
                    Esc
                  </kbd>{" "}
                  {shortcutsCopy("close")}
                </li>
                {printableEnabled ? (
                  <>
                    <li>
                      <kbd dir="ltr" className="rounded border border-border px-1">
                        /
                      </kbd>{" "}
                      {shortcutsCopy("open")}
                    </li>
                    {shortcuts.map((shortcut) => (
                      <li key={shortcut.key}>
                        <kbd dir="ltr" className="rounded border border-border px-1">
                          g {shortcut.key}
                        </kbd>{" "}
                        {t(shortcut.labelKey)}
                      </li>
                    ))}
                  </>
                ) : null}
              </ul>
              <Switch
                checked={printableEnabled}
                onCheckedChange={setPrintableEnabled}
                label={shortcutsCopy("enable")}
                description={shortcutsCopy("description")}
              />
            </div>
          </details>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
