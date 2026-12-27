"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Search,
  Filter,
  ArrowUpDown,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { FilterSelect } from "@/components/ui/select";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu } from "@/components/ui/overlay";
import styles from "./admin-list-controls.module.css";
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
  sort?: { label: string; options: { label: string; href: string }[] };
  resultCount?: number;
  savedViews?: ReactNode;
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
  useEffect(() => {
    if (value.trim() === initial) return;
    const timer = window.setTimeout(() => onSearch(value), 350);
    return () => window.clearTimeout(timer);
  }, [initial, onSearch, value]);
  return (
    <form
      className={styles.search}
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
          className={cn(
            "h-10 w-full rounded-lg ps-9 pe-10 [&::-webkit-search-cancel-button]:hidden",
            styles.searchInput,
          )}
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
      <Button type="submit" variant="outline" className={styles.searchSubmit}>
        {label}
      </Button>
    </form>
  );
}

export function AdminListToolbar({
  filters = [],
  children,
  searchPlaceholder,
  searchable = true,
  sort,
  resultCount,
  savedViews,
}: ToolbarProps) {
  const locale = useLocale();
  const t = useTranslations("common");
  const ar = locale === "ar";
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const filterLabel = t("filters");
  const searchValue = params.get("q") ?? "";
  const visibleFilters = filters.filter((filter) => filter.key !== "order");
  const orderFilter = filters.find((filter) => filter.key === "order" && filter.type !== "date");
  const orderChoices = orderFilter && orderFilter.type !== "date" ? orderFilter.options : undefined;
  const count = visibleFilters.filter((filter) => Boolean(params.get(filter.key))).length;
  const change = (values: Record<string, string>, mode: "push" | "replace" = "push") => {
    router[mode](getListDestination(pathname, params.toString(), { ...values, page: "1" }), { scroll: false });
  };
  const setDrawer = (next: boolean) => {
    if (next) setDraft(Object.fromEntries(visibleFilters.map((filter) => [filter.key, params.get(filter.key) ?? ""])));
    setOpen(next);
  };
  return (
    <div className={styles.bar}>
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
      <div className={styles.controls}>
        {visibleFilters.length || savedViews ? (
          <Dialog.Root open={open} onOpenChange={setDrawer}>
            <Dialog.Trigger asChild>
              <Button variant="outline" className={styles.tool}>
                <Filter aria-hidden /> {filterLabel}
                {count ? (
                  <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-xs text-primary">{count}</span>
                ) : null}
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
              <Dialog.Content
                dir={ar ? "rtl" : "ltr"}
                className="platform-list-filter deck-end fixed inset-y-(--float-gap) end-(--float-gap) z-50 flex w-[calc(100vw-2*var(--float-gap))] max-w-[460px] min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-lg data-[state=closed]:animate-deck-out data-[state=open]:animate-deck-in"
              >
                <header className="flex items-start gap-3 border-b border-border bg-surface p-4 sm:p-5">
                  <span aria-hidden="true" className="platform-list-filter-icon">
                    <SlidersHorizontal size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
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
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
                  <form
                    id={formId}
                    className="rounded-xl border border-border bg-surface p-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      change(Object.fromEntries(visibleFilters.map((filter) => [filter.key, draft[filter.key] ?? ""])));
                      setOpen(false);
                    }}
                  >
                    <div className="space-y-4">
                      {visibleFilters.map((filter) => (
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
                  </form>
                  {savedViews ? (
                    <details className={styles.savedViews}>
                      <summary>{ar ? "طرق العرض المحفوظة" : "Saved views"}</summary>
                      <p>
                        {ar
                          ? "طبّق عوامل التصفية أولاً، ثم احفظ طريقة العرض الحالية."
                          : "Apply your filters first, then save the current view."}
                      </p>
                      {savedViews}
                    </details>
                  ) : null}
                </div>
                <footer className="flex shrink-0 flex-wrap justify-between gap-3 border-t border-border bg-surface p-4 sm:p-5">
                  <Button type="button" variant="secondary" onClick={() => setDraft({})}>
                    {t("clearFilters")}
                  </Button>
                  <Button type="submit" form={formId}>
                    {ar ? "تطبيق الفلاتر" : "Apply filters"}
                  </Button>
                </footer>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        ) : null}
        {sort || orderChoices?.length ? (
          <DropdownMenu
            listStyle
            dir={ar ? "rtl" : "ltr"}
            align="start"
            trigger={
              <Button variant="outline" className={styles.tool}>
                <ArrowUpDown aria-hidden />
                {sort?.label ??
                  orderChoices?.find(({ value }) => value === params.get("order"))?.label ??
                  orderFilter?.label}
              </Button>
            }
            items={[
              { type: "label", label: ar ? "ترتيب حسب" : "Sort by" },
              ...(sort?.options.map((option) => ({
                label: option.label,
                icon: option.label === sort.label ? <Check /> : <ArrowUpDown />,
                onSelect: () => router.push("/" + locale + option.href, { scroll: false }),
              })) ?? [
                {
                  label: ar ? "الترتيب الافتراضي" : "Default order",
                  icon: params.get("order") ? <ArrowUpDown /> : <Check />,
                  onSelect: () => change({ order: "" }),
                },
                ...(orderChoices ?? []).map((option) => ({
                  label: option.label,
                  icon: option.value === params.get("order") ? <Check /> : <ArrowUpDown />,
                  onSelect: () => change({ order: option.value }),
                })),
              ]),
            ]}
          />
        ) : null}
      </div>
      {typeof resultCount === "number" || children ? (
        <div className={styles.trailing}>
          {typeof resultCount === "number" ? (
            <span className={styles.count}>
              <span aria-hidden="true" />
              <strong>{new Intl.NumberFormat(locale).format(resultCount)}</strong> {ar ? "نتيجة" : "results"}
            </span>
          ) : null}
          {children}
        </div>
      ) : null}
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
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-13 text-muted">
      <p aria-live="polite">{t("showing", { from, to, total })}</p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          {t("rowsPerPage")}
          <FilterSelect value={pageSize} onChange={(event) => go({ size: event.target.value, page: "1" })}>
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </FilterSelect>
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
      className={buttonClass("ghost", iconOnly ? "icon-sm" : "sm")}
    >
      <Icon aria-hidden />
      {iconOnly ? null : label}
    </Link>
  );
}
