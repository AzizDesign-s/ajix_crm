"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Eye, Pencil, Search, SlidersHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PAGE_SIZES } from "@/config/site";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { getListDestination, listPageWindow } from "./admin-list-model";

export type AdminListFilter =
  | {
      key: string;
      label: string;
      type?: "select";
      emptyLabel?: string;
      options: readonly { value: string; label: string }[];
    }
  | { key: string; label: string; type: "date" };

type ToolbarProps = {
  filters?: readonly AdminListFilter[];
  children?: ReactNode;
  searchPlaceholder?: string;
  searchable?: boolean;
};

const selectClass =
  "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function SearchForm({
  initial,
  label,
  placeholder,
  onSearch,
  isArabic,
}: {
  initial: string;
  label: string;
  placeholder: string;
  onSearch: (value: string) => void;
  isArabic: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex w-full min-w-0 items-center gap-2 sm:max-w-md"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(value);
      }}
    >
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted" />
        <Input
          aria-label={label}
          type="search"
          value={value}
          maxLength={100}
          placeholder={placeholder}
          className="h-10 w-full rounded-lg ps-9 pe-10 [&::-webkit-search-cancel-button]:hidden"
          onChange={(event) => setValue(event.target.value)}
        />
        {value ? (
          <button
            type="button"
            className="absolute inset-y-0 end-1 my-auto grid size-8 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground"
            aria-label={isArabic ? "مسح البحث" : "Clear search"}
            onClick={() => {
              setValue("");
              onSearch("");
            }}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      <Button type="submit" variant="outline" className="h-10 shrink-0">
        {label}
      </Button>
    </form>
  );
}

export function AdminListToolbar({ filters = [], children, searchPlaceholder, searchable = true }: ToolbarProps) {
  const locale = useLocale();
  const t = useTranslations("common");
  const ar = locale === "ar";
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const filterLabel = t("filters");
  const searchValue = params.get("q") ?? "";
  const count = filters.filter((filter) => Boolean(params.get(filter.key))).length;
  const change = (values: Record<string, string>, mode: "push" | "replace" = "push") => {
    router[mode](getListDestination(pathname, params.toString(), { ...values, page: "1" }), { scroll: false });
  };
  const setDrawer = (next: boolean) => {
    if (next) setDraft(Object.fromEntries(filters.map((filter) => [filter.key, params.get(filter.key) ?? ""])));
    setOpen(next);
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      {searchable ? (
        <SearchForm
          key={searchValue}
          initial={searchValue}
          label={t("search")}
          isArabic={ar}
          placeholder={searchPlaceholder ?? t("searchPlaceholder")}
          onSearch={(v) => {
            if (v.trim() !== searchValue) change({ q: v.trim() }, "replace");
          }}
        />
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {filters.length ? (
          <Dialog.Root open={open} onOpenChange={setDrawer}>
            <Dialog.Trigger asChild>
              <Button variant="outline" className="h-10">
                <SlidersHorizontal aria-hidden /> {filterLabel}
                {count ? (
                  <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-xs text-primary">{count}</span>
                ) : null}
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-fade-in" />
              <Dialog.Content
                dir={ar ? "rtl" : "ltr"}
                className="fixed inset-y-3 end-3 z-50 flex w-[calc(100%_-_1.5rem)] max-w-sm min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface-elevated shadow-xl data-[state=open]:animate-fade-in sm:inset-y-5 sm:end-5"
              >
                <header className="flex items-start justify-between gap-3 border-b border-border p-5">
                  <div>
                    <Dialog.Title className="font-semibold">{filterLabel}</Dialog.Title>
                    <Dialog.Description className="mt-1 text-sm text-muted">
                      {ar ? "اختر الفلاتر ثم طبّقها على القائمة." : "Choose filters, then apply them to the list."}
                    </Dialog.Description>
                  </div>
                  <Dialog.Close asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={ar ? "إغلاق" : "Close"}>
                      <X aria-hidden />
                    </Button>
                  </Dialog.Close>
                </header>
                <form
                  className="flex min-h-0 flex-1 flex-col"
                  onSubmit={(event) => {
                    event.preventDefault();
                    change(Object.fromEntries(filters.map((filter) => [filter.key, draft[filter.key] ?? ""])));
                    setOpen(false);
                  }}
                >
                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                    {filters.map((filter) => (
                      <label key={filter.key} className="block space-y-1.5">
                        <span className="block text-sm font-medium">{filter.label}</span>
                        {filter.type === "date" ? (
                          <Input
                            type="date"
                            value={draft[filter.key] ?? ""}
                            onChange={(event) => setDraft({ ...draft, [filter.key]: event.target.value })}
                          />
                        ) : (
                          <select
                            className={selectClass}
                            value={draft[filter.key] ?? ""}
                            onChange={(event) => setDraft({ ...draft, [filter.key]: event.target.value })}
                          >
                            <option value="">{filter.emptyLabel ?? (ar ? "الكل" : "All")}</option>
                            {filter.options
                              .filter((option) => option.value !== "")
                              .map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                          </select>
                        )}
                      </label>
                    ))}
                  </div>
                  <footer className="flex flex-wrap justify-between gap-2 border-t border-border p-5">
                    <Button type="button" variant="outline" onClick={() => setDraft({})}>
                      {t("clearFilters")}
                    </Button>
                    <Button type="submit">{ar ? "تطبيق الفلاتر" : "Apply filters"}</Button>
                  </footer>
                </form>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        ) : null}
        {children}
      </div>
    </div>
  );
}

export function AdminListPagination({ page, pageSize, total }: { page: number; pageSize: number; total: number }) {
  const t = useTranslations("common");
  const ar = useLocale() === "ar";
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams();
  const { pages, current, from, to, window } = listPageWindow(page, pageSize, total);
  const go = (values: Record<string, string>) =>
    router.push(getListDestination(pathname, params.toString(), values), { scroll: false });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted">
      <p aria-live="polite">{t("showing", { from, to, total })}</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          {t("rowsPerPage")}
          <select
            className="h-8 rounded-lg border border-border-strong bg-surface px-2 text-xs text-foreground"
            value={pageSize}
            onChange={(event) => go({ size: event.target.value, page: "1" })}
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <nav className="flex items-center gap-1" aria-label={ar ? "صفحات القائمة" : "List pages"}>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("previous")}
            disabled={page <= 1}
            onClick={() => go({ page: String(Math.min(page - 1, pages)) })}
          >
            <ChevronLeft aria-hidden className="rtl:rotate-180" />
          </Button>
          <div className="hidden items-center gap-1 sm:flex">
            {window.map((item) =>
              typeof item === "string" ? (
                <span key={item} aria-hidden className="px-0.5">
                  …
                </span>
              ) : (
                <Button
                  key={item}
                  variant={item === current && page <= pages ? "primary" : "outline"}
                  size="icon-sm"
                  aria-current={item === current && page <= pages ? "page" : undefined}
                  aria-label={t("pageOf", { page: item, pages })}
                  onClick={() => go({ page: String(item) })}
                >
                  {item}
                </Button>
              ),
            )}
          </div>
          <span className="px-1 sm:hidden">{t("pageOf", { page: current, pages })}</span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("next")}
            disabled={page >= pages}
            onClick={() => go({ page: String(page + 1) })}
          >
            <ChevronRight aria-hidden className="rtl:rotate-180" />
          </Button>
        </nav>
      </div>
    </div>
  );
}

export function AdminRowAction({
  href,
  label,
  kind = "view",
  iconOnly = false,
}: {
  href: string;
  label: string;
  kind?: "view" | "edit";
  iconOnly?: boolean;
}) {
  const Icon = kind === "edit" ? Pencil : Eye;
  return (
    <Link
      href={href}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      className={cn(
        buttonClass("ghost", iconOnly ? "icon-sm" : "sm"),
        kind === "edit"
          ? "bg-orange-500/10 text-orange-800 hover:bg-orange-500/20 hover:text-orange-900 dark:text-orange-300 dark:hover:text-orange-200"
          : "bg-blue-500/10 text-blue-800 hover:bg-blue-500/20 hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200",
      )}
    >
      <Icon aria-hidden />
      {iconOnly ? null : label}
    </Link>
  );
}
