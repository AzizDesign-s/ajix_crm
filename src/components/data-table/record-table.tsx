"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Eye, LayoutGrid, List, Milestone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { rememberRecordOrder } from "@/components/shared/record-order";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge, toneOf, type Tone } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { EmptyState } from "@/components/ui/feedback";
import { Modal, Sheet } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import { currentPageSelectedIds, selectedExportLimit } from "@/lib/selected-workspace-export";
import type { ActionResult } from "@/lib/errors";
import { exportableColumnKeys } from "@/lib/visible-record-export";
import { matchingRecordIds } from "@/features/records/bulk-directory-actions";
import { bulkSelectionLimit, bulkShortfall } from "@/features/records/bulk-result";
import type { MatchTable } from "@/lib/workspace-match-query";
import { useFormatLocale } from "@/components/format-locale";
import { plainLocale } from "@/lib/format-preferences";
import { RelativeTime } from "@/components/shared/relative-time";
import { cn, formatCurrency, formatDate, formatDateTime, formatNumber } from "@/lib/utils";
import { ScrollColumns } from "./scroll-columns";
import { placePinnedRecordColumn } from "./record-column-visibility-model";
import type { WorkspaceTableDefaults } from "./workspace-table-default-controls";
import { ExportMatchingRecords } from "./export-matching-records";
import { RecordRowMenu, RowQuickEdit } from "./record-row-menu";
import { recordPreviewEntries, recordPreviewPosition, type RecordPreviewEntry } from "./record-preview-model";
import { Segment, SegmentedGroup } from "@/components/ui/segmented";
import { FilterSelect } from "@/components/ui/select";
import { RecordTableFocusFrame, RecordTableFocusToggle } from "./record-table-focus-frame";
import { RecordColumnVisibility, useRecordColumnVisibility } from "./record-column-visibility";
import { measureRecordColumn, RecordResizeHandle, useRecordColumnWidths } from "./record-column-widths";
import { minRecordWidth } from "./record-column-widths-model";
import { tableSortLabel, tableSortState } from "./sort-accessibility";
import { Pagination } from "./pagination";
import { GROUP_KEY, groupKey, groupPageRows } from "./record-grouping-model";
import {
  recordCardView,
  recordLayoutQuery,
  recordTimelineDays,
  recordTimelineFields,
  recordTimelineQuery,
  recordTimelineView,
  type TimelineField,
} from "./record-layout-model";

export type ColumnType =
  | "text"
  | "link"
  | "status"
  | "badge"
  | "currency"
  | "number"
  | "date"
  | "datetime"
  | "relative"
  | "user"
  | "boolean"
  | "mono"
  | "percent";

export type ColumnSpec = {
  key: string;
  label: string;
  type?: ColumnType;
  sortable?: boolean;
  /** For type=link: path prefix; the row id is appended unless hrefKey is set. */
  href?: string;
  hrefKey?: string;
  subKey?: string;
  currencyKey?: string;
  /** Value → translated label (status/badge). */
  labels?: Record<string, string>;
  tones?: Record<string, Tone>;
  toneKey?: string;
  hideOnMobile?: boolean;
  required?: boolean;
  align?: "start" | "end";
};

export type BulkAction = {
  key: string;
  label: string;
  options?: Option[];
  optionLabel?: string;
  destructive?: boolean;
  confirm?: string;
  /** Needs details only loaded for the current page. */
  pageOnly?: boolean;
};

type Row = Record<string, unknown> & { id: string };

const actionsWidth = 104;
const selectWidth = 48;

/** The preview and menu buttons of one record. */
function RecordRowActions({
  col,
  row,
  locale,
  tz,
  preview,
}: {
  col: ColumnSpec;
  row: Row;
  locale: string;
  tz: string;
  preview?: PreviewContext;
}) {
  const value = row[col.key];
  if (value === null || value === undefined || value === "") return null;
  const href = col.hrefKey ? String(row[col.hrefKey] ?? "") : `${col.href ?? ""}/${row.id}`;
  return (
    <>
      {preview && col.key === preview.primaryKey ? (
        <RecordPreviewDrawer
          key={preview.scope + ":" + row.id}
          rowId={row.id}
          column={col}
          context={preview}
          locale={locale}
          timezone={tz}
        />
      ) : null}
      <RecordRowMenu
        rowId={row.id}
        name={String(row[col.key] ?? "")}
        href={href}
        locale={plainLocale(locale)}
        readOnly={row._readOnly === true}
      />
    </>
  );
}

function renderCell(
  col: ColumnSpec,
  row: Row,
  locale: string,
  tz: string,
  wrapText = false,
  preview?: PreviewContext,
  withActions = true,
): ReactNode {
  const value = row[col.key];
  const empty = value === null || value === undefined || value === "";
  switch (col.type) {
    case "link": {
      const href = col.hrefKey ? String(row[col.hrefKey] ?? "") : `${col.href ?? ""}/${row.id}`;
      return (
        <div className="flex min-w-0 items-center gap-1">
          <div className="min-w-0 flex-1">
            <Link
              href={href}
              className="font-medium text-foreground hover:text-primary hover:underline max-md:inline-block max-md:py-1.5"
            >
              {empty ? "—" : String(value)}
            </Link>
            {col.subKey && row[col.subKey] ? (
              <p className={cn("text-xs text-muted", wrapText ? "[overflow-wrap:anywhere]" : "truncate")}>
                {String(row[col.subKey])}
              </p>
            ) : null}
          </div>
          {withActions ? <RecordRowActions col={col} row={row} locale={locale} tz={tz} preview={preview} /> : null}
        </div>
      );
    }
    case "status":
      return empty ? (
        "—"
      ) : (
        <StatusBadge
          status={String(value)}
          label={col.labels?.[String(value)] ?? String(value)}
          tone={col.tones?.[String(value)]}
        />
      );
    case "badge":
      return empty ? (
        "—"
      ) : (
        <Badge tone={col.toneKey ? toneOf(String(row[col.toneKey] ?? "")) : "slate"}>
          {col.labels?.[String(value)] ?? String(value)}
        </Badge>
      );
    case "currency":
      return (
        <span className="tabular">
          {formatCurrency(value as number, String(row[col.currencyKey ?? "currency"] ?? "AED"), locale)}
        </span>
      );
    case "number":
      return <span className="tabular">{empty ? "—" : formatNumber(value as number, locale)}</span>;
    case "percent":
      return <span className="tabular">{empty ? "—" : `${value}%`}</span>;
    case "date":
      return <span className="tabular text-muted">{formatDate(value as string, locale, tz)}</span>;
    case "datetime":
      return <span className="tabular text-muted">{formatDateTime(value as string, locale, tz)}</span>;
    case "relative":
      return (
        <span
          className="whitespace-nowrap text-muted"
          title={value ? formatDateTime(value as string, locale, tz) : undefined}
        >
          <RelativeTime value={value as string} locale={locale} />
        </span>
      );
    case "user":
      return empty ? (
        <span className="text-muted">—</span>
      ) : (
        <span className="flex items-center gap-2">
          <Avatar name={String(value)} size="xs" />
          <span className={cn("min-w-0", wrapText ? "[overflow-wrap:anywhere]" : "truncate")}>{String(value)}</span>
        </span>
      );
    case "boolean":
      return value ? "✓" : "—";
    case "mono":
      return <span className="font-mono text-xs">{empty ? "—" : String(value)}</span>;
    default:
      // In Arabic, a phone number would otherwise show its plus sign at the wrong end.
      return empty ? (
        <span className="text-muted">—</span>
      ) : (
        <bdi dir={/^[+\d][\d\s()-]+$/.test(String(value)) ? "ltr" : undefined}>{String(value)}</bdi>
      );
  }
}

const rowName = (rows: Row[], id: string, key: string) => String(rows.find((row) => row.id === id)?.[key] ?? "");

type PreviewContext = {
  scope: string;
  rows: Row[];
  entries: RecordPreviewEntry[];
  fields: ColumnSpec[];
  primaryKey: string;
};

function RecordPreviewDrawer({
  rowId,
  column,
  context,
  locale,
  timezone,
}: {
  rowId: string;
  column: ColumnSpec;
  context: PreviewContext;
  locale: string;
  timezone: string;
}) {
  const t = useTranslations("recordPreview");
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(rowId);
  const position = recordPreviewPosition(context.entries, selectedId);
  const record = context.rows.find(({ id }) => id === selectedId);
  const triggerPosition = recordPreviewPosition(context.entries, rowId);
  if (!triggerPosition) return null;
  const available = Boolean(position && record);
  return (
    <Sheet
      open={open && available}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setSelectedId(rowId);
        setOpen(nextOpen);
      }}
      title={t("title")}
      description={t("description")}
      trigger={
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="min-h-11 min-w-11 shrink-0 md:min-h-8 md:min-w-8"
          aria-label={[t("open"), rowName(context.rows, rowId, context.primaryKey)].filter(Boolean).join(": ")}
          title={t("open")}
        >
          <Eye aria-hidden />
        </Button>
      }
      footer={
        position && record ? (
          <Link href={position.current.href} className={buttonClass("primary")} prefetch={false}>
            {t("full")}
          </Link>
        ) : null
      }
    >
      {position && record ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!position.previous}
              onClick={() => position.previous && setSelectedId(position.previous.id)}
            >
              {t("previous")}
            </Button>
            <p role="status" className="text-xs text-muted">
              {t("position", { current: position.index + 1, total: position.total })}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!position.next}
              onClick={() => position.next && setSelectedId(position.next.id)}
            >
              {t("next")}
            </Button>
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{String(record[column.key] ?? "—")}</h3>
            {column.subKey && record[column.subKey] ? (
              <p className="text-sm [overflow-wrap:anywhere] text-muted">{String(record[column.subKey])}</p>
            ) : null}
          </div>
          <dl className="space-y-3">
            {context.fields
              .filter((field) => field.key !== column.key)
              .map((field) => (
                <div key={field.key} className="min-w-0 border-b border-border pb-3">
                  <dt className="text-xs text-muted">{field.label}</dt>
                  <dd className="mt-1 text-sm [overflow-wrap:anywhere]">
                    {renderCell(
                      field.type === "link" ? { ...field, type: "text" } : field,
                      record,
                      locale,
                      timezone,
                      true,
                    )}
                  </dd>
                </div>
              ))}
          </dl>
        </div>
      ) : null}
    </Sheet>
  );
}

export function RecordTable({
  rows: pageRows,
  columns,
  total,
  page,
  pageSize,
  sort,
  direction,
  bulkActions,
  onBulk,
  matchTable,
  emptyTitle,
  emptyBody,
  emptyAction,
  timezone = "Asia/Dubai",
  toolbar,
  paginate = true,
  columnScope,
  selectedExportHref,
  visibleLeadCsv = false,
  allowCards = false,
  timelineFields,
  workspaceDefaults,
  quickEdit = false,
}: {
  rows: Row[];
  columns: ColumnSpec[];
  total: number;
  page: number;
  pageSize: number;
  sort?: string;
  direction?: "asc" | "desc";
  bulkActions?: BulkAction[];
  onBulk?: (action: string, ids: string[], value?: string) => Promise<ActionResult<unknown>>;
  matchTable?: MatchTable;
  emptyTitle: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  timezone?: string;
  toolbar?: ReactNode;
  paginate?: boolean;
  columnScope?: string;
  selectedExportHref?: string;
  visibleLeadCsv?: boolean;
  allowCards?: boolean;
  /** Sortable dates a timeline may follow besides the date columns already in the table. */
  timelineFields?: TimelineField[];
  workspaceDefaults?: WorkspaceTableDefaults;
  /** Offers quick edit in the row menu. Every save is checked again for that record. */
  quickEdit?: boolean;
}) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const formatLocale = useFormatLocale();
  const ar = locale === "ar";
  const viewCopy = useTranslations("workspaceRecordLayout");
  const cardView = recordCardView(allowCards, new URLSearchParams(params.toString()));
  const dates = allowCards ? recordTimelineFields(columns, timelineFields) : [];
  const timeline = recordTimelineView(dates, new URLSearchParams(params.toString()), sort);
  const openLayout = (next: string) => router.push(pathname + (next ? "?" + next : ""));
  const switchCardView = (cards: boolean) =>
    openLayout(recordLayoutQuery(new URLSearchParams(params.toString()), cards));
  const openTimeline = (key: string, order: "asc" | "desc" = "desc") =>
    openLayout(recordTimelineQuery(new URLSearchParams(params.toString()), key, order));
  const scope = pathname + "?" + params.toString() + ":" + page + ":" + pageSize;
  const [selectionState, setSelectionState] = useState<{ scope: string; value: RowSelectionState }>({
    scope,
    value: {},
  });
  const selection = selectionState.scope === scope ? selectionState.value : {};
  const setSelection = (update: RowSelectionState | ((current: RowSelectionState) => RowSelectionState)) => {
    setMatched(null);
    setSelectionState((state) => ({
      scope,
      value: typeof update === "function" ? update(state.scope === scope ? state.value : {}) : update,
    }));
  };
  const [pending, startTransition] = useTransition();
  const visibility = useRecordColumnVisibility(columnScope, columns, workspaceDefaults);
  const displayedColumns = visibility.ordered.filter((column) => !visibility.hidden.has(column.key));
  const groupCopy = useTranslations("recordGrouping");
  const groupable = columnScope && !timeline ? displayedColumns.filter((column) => groupKey(column.key)) : [];
  const groupColumn = groupable.find((column) => column.key === params.get(GROUP_KEY));
  const grouping = groupColumn?.key;
  const { rows, headings } = useMemo(
    () =>
      grouping
        ? groupPageRows(pageRows, (row) => {
            const value = row[grouping];
            return value === null || value === undefined || value === "" ? null : String(value);
          })
        : { rows: pageRows, headings: null },
    [pageRows, grouping],
  );
  const groupHeading = (id: string) => {
    const heading = headings?.get(id);
    if (!heading) return null;
    const label = heading.value === null ? groupCopy("empty") : (groupColumn?.labels?.[heading.value] ?? heading.value);
    return (
      <span className="flex min-w-0 items-center gap-2 text-xs font-semibold">
        <bdi className="truncate">{label}</bdi>
        <span className="tabular font-normal text-muted">{groupCopy("count", { count: heading.count })}</span>
      </span>
    );
  };
  const order = rows.map(({ id }) => id).join(",");
  useEffect(() => {
    if (columnScope && order) rememberRecordOrder(columnScope, order.split(","));
  }, [columnScope, order]);
  const [dialog, setDialog] = useState<BulkAction | null>(null);
  const [dialogValue, setDialogValue] = useState("");
  const bulkCopy = useTranslations("bulkRecords");
  const [matched, setMatched] = useState<{ scope: string; ids: string[] } | null>(null);
  if (selectionState.scope !== scope) {
    setSelectionState({ scope, value: {} });
    setDialog(null);
    setDialogValue("");
  }
  const exportPath =
    selectedExportHref && /^\/api\/export\/(leads|contacts|companies|deals|products)$/.test(selectedExportHref)
      ? selectedExportHref
      : undefined;
  const selectable = Boolean(exportPath || (bulkActions?.length && onBulk));
  const selectPageLabel = ar ? "تحديد صفوف الصفحة الحالية" : "Select rows on this page";
  const nameKey = columns.find((column) => column.type === "link")?.key ?? columns[0]?.key ?? "";
  const selectRowLabel = (row: Row) =>
    [ar ? "تحديد" : "Select", String(row[nameKey] ?? "") || (ar ? "الصف" : "row")].join(" ");

  const pinnedEnd = visibility.layout.pinnedEnd;
  const pinnedStart = visibility.layout.pinnedStart;
  const frozenActions = visibility.layout.frozenActions === true;
  const desktopColumns = placePinnedRecordColumn(
    displayedColumns,
    visibility.allowed,
    pinnedEnd ?? pinnedStart,
    pinnedStart ? "start" : "end",
  );
  const exportTable = exportPath?.split("/").at(-1) ?? "";
  const exportKeys = exportableColumnKeys(exportTable);
  const exportableColumns = visibleLeadCsv
    ? desktopColumns
    : exportKeys
      ? desktopColumns.filter(({ key }) => exportKeys.has(key))
      : [];
  const previewColumn = displayedColumns.find((column) => column.type === "link");
  const previewEntries =
    columnScope && previewColumn ? recordPreviewEntries(rows, previewColumn, locale, pathname) : [];
  const previewScope = columnScope + ":" + scope + ":" + previewEntries.map(({ id }) => id).join(",");
  const desktopPreview =
    previewColumn && previewEntries.length
      ? { scope: previewScope, rows, entries: previewEntries, fields: desktopColumns, primaryKey: previewColumn.key }
      : undefined;
  const mobilePreview =
    desktopPreview && displayedColumns[0]?.key === desktopPreview.primaryKey
      ? {
          ...desktopPreview,
          fields: [
            displayedColumns[0],
            ...displayedColumns
              .slice(1)
              .filter((column) => !column.hideOnMobile)
              .slice(0, 4),
          ],
        }
      : undefined;
  const frozenName = visibility.layout.frozenName === true ? desktopColumns[0]?.key : undefined;
  const allowedWidths = new Set(columns.map(({ key }) => key).filter((key) => key !== "_select"));
  const {
    widths,
    save: saveWidth,
    saveAll: saveWidths,
    restore: restoreWidths,
  } = useRecordColumnWidths(columnScope, allowedWidths);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fitWidths = () => {
    const headings = Array.from(tableRef.current?.querySelectorAll<HTMLTableCellElement>("th[data-column]") ?? []);
    saveWidths(
      headings.flatMap((heading) => {
        const width = heading.offsetParent ? measureRecordColumn(heading) : null;
        return width === null ? [] : [[heading.dataset.column ?? "", width] as const];
      }),
    );
  };
  const resized = desktopColumns.some(({ key }) => widths.has(key));
  const exact = desktopColumns.every(({ key }) => widths.has(key));
  const tableFloor = desktopColumns.reduce(
    (sum, { key }) => sum + (widths.get(key) ?? minRecordWidth),
    (selectable ? selectWidth : 0) + (frozenActions ? actionsWidth : 0),
  );
  const edge = (id: string, heading: boolean) => {
    const fill = heading ? "z-20 bg-surface-muted" : "z-10 bg-surface group-hover/record-row:bg-surface-muted";
    if (id === "_actions") return cn("sticky end-0 w-[104px] min-w-[104px] border-s border-border px-2", fill);
    if (id === pinnedEnd) return cn("sticky border-s border-border", frozenActions ? "end-[104px]" : "end-0", fill);
    if (id === pinnedStart) return cn("sticky start-0 border-e border-border", fill);
    if (id === "_select" && frozenName) return cn("sticky start-0 w-12 min-w-12", fill);
    if (id === frozenName) return cn("sticky border-e border-border", selectable ? "start-12" : "start-0", fill);
    return null;
  };
  const spacing = visibility.layout.density;
  const wrapText = visibility.layout.wrapText === true;
  const stickyHeader = visibility.layout.stickyHeader === true;
  const rowPadding = spacing === "compact" ? "py-1.5" : spacing === "spacious" ? "py-4" : "py-2.5";
  const headingPadding = spacing === "compact" ? "py-2" : spacing === "spacious" ? "py-4" : "py-3";
  const sortHref = (key: string) => {
    const next = new URLSearchParams(params.toString());
    const nextDir = sort === key && direction === "asc" ? "desc" : "asc";
    next.set("sort", key);
    next.set("dir", nextDir);
    return `${pathname}?${next.toString()}`;
  };

  const columnDefs = useMemo<ColumnDef<Row>[]>(() => {
    const defs: ColumnDef<Row>[] = desktopColumns.map((col) => ({
      id: col.key,
      header: () =>
        col.sortable ? (
          <button
            type="button"
            onClick={() => router.push(sortHref(col.key))}
            className="inline-flex items-center gap-1 [text-transform:inherit] hover:text-foreground"
            aria-label={tableSortLabel(col.label, locale)}
          >
            {col.label}
            {sort === col.key ? (
              direction === "asc" ? (
                <ArrowUp aria-hidden className="size-3" />
              ) : (
                <ArrowDown aria-hidden className="size-3" />
              )
            ) : (
              <ArrowUpDown className="size-3 opacity-40" />
            )}
          </button>
        ) : (
          col.label
        ),
      cell: ({ row }) =>
        renderCell(col, row.original, formatLocale, timezone, wrapText, desktopPreview, !frozenActions),
      meta: col,
    }));
    const actionColumn = desktopColumns.find((column) => column.type === "link");
    if (frozenActions && actionColumn) {
      defs.push({
        id: "_actions",
        header: () => <span className="sr-only">{t("actions")}</span>,
        cell: ({ row }) => (
          <span className="flex items-center justify-end gap-1">
            <RecordRowActions
              col={actionColumn}
              row={row.original}
              locale={formatLocale}
              tz={timezone}
              preview={desktopPreview}
            />
          </span>
        ),
      });
    }
    if (selectable) {
      defs.unshift({
        id: "_select",
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllRowsSelected() ? true : table.getIsSomeRowsSelected() ? "indeterminate" : false}
            onCheckedChange={(v) => table.toggleAllRowsSelected(Boolean(v))}
            aria-label={selectPageLabel}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(Boolean(v))}
            aria-label={selectRowLabel(row.original)}
          />
        ),
      });
    }
    return defs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    desktopColumns,
    sort,
    direction,
    locale,
    formatLocale,
    selectable,
    params,
    wrapText,
    selectPageLabel,
    nameKey,
    desktopPreview,
    frozenActions,
    t,
  ]);

  // TanStack Table returns live methods that cannot be safely memoized by React Compiler.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns: columnDefs,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => r.id,
    enableRowSelection: selectable,
    state: { rowSelection: selection },
    onRowSelectionChange: setSelection,
    manualSorting: true,
    manualPagination: true,
  });

  const pageIds = currentPageSelectedIds(rows, selection);
  const allMatching = matched?.scope === scope && pageIds.length === rows.length;
  const selectedIds = allMatching ? matched.ids : pageIds;
  const canMatchAll = Boolean(
    matchTable && onBulk && bulkActions?.length && rows.length && pageIds.length === rows.length && total > rows.length,
  );
  function selectMatching() {
    if (!matchTable) return;
    startTransition(async () => {
      const result = await matchingRecordIds({ table: matchTable, filters: params.toString() });
      if (result.ok) setMatched({ scope, ids: result.data.ids });
      else toast.error(result.error);
    });
  }
  function exportSelected() {
    if (!exportPath || !selectedIds.length || selectedIds.length > selectedExportLimit) return;
    startTransition(async () => {
      try {
        const response = await fetch(exportPath, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ids: selectedIds, filters: params.toString() }),
          cache: "no-store",
        });
        if (response.status === 429) {
          toast.error(bulkCopy("exportLimit"));
          return;
        }
        if (!response.ok || !response.headers.get("content-type")?.startsWith("text/csv")) throw new Error();
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = (exportPath.split("/").at(-1) ?? "records") + "-selected.csv";
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      } catch {
        toast.error(
          ar
            ? "تعذر تصدير الصفوف المحددة. حدّث الصفحة وأعد التحديد."
            : "Could not export selected rows. Refresh and select them again.",
        );
      }
    });
  }

  const runBulk = (action: BulkAction, value?: string) => {
    if (!onBulk) return;
    startTransition(async () => {
      const result = await onBulk(action.key, selectedIds, value);
      if (result.ok) {
        const short = bulkShortfall(result.data);
        if (short) toast.warning(bulkCopy("partial", short));
        else toast.success(result.message ?? t("saved"));
        setSelection({});
        setDialog(null);
        router.refresh();
      } else toast.error(result.error);
    });
  };

  return (
    <RowQuickEdit value={quickEdit && matchTable ? matchTable : null}>
      <RecordTableFocusFrame scope={columnScope}>
        {toolbar}
        {allowCards || columnScope ? (
          <div
            className={cn(
              "flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-border px-4 pb-3 md:gap-x-3",
              !toolbar && "pt-3",
            )}
          >
            {allowCards ? (
              <SegmentedGroup label={viewCopy("title")}>
                <Segment active={!cardView && !timeline} onClick={() => switchCardView(false)}>
                  <List aria-hidden />
                  <span className="max-md:sr-only">{viewCopy("list")}</span>
                </Segment>
                <Segment active={cardView} onClick={() => switchCardView(true)}>
                  <LayoutGrid aria-hidden />
                  <span className="max-md:sr-only">{viewCopy("cards")}</span>
                </Segment>
                {dates[0] ? (
                  <Segment
                    active={Boolean(timeline)}
                    onClick={() => openTimeline(dates.find(({ key }) => key === sort)?.key ?? dates[0]!.key)}
                  >
                    <Milestone aria-hidden />
                    <span className="max-md:sr-only">{viewCopy("timeline")}</span>
                  </Segment>
                ) : null}
              </SegmentedGroup>
            ) : null}
            {timeline ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-muted">
                  {viewCopy("timelineBy")}
                  <FilterSelect value={timeline.key} onChange={(event) => openTimeline(event.target.value, direction)}>
                    {dates.map((date) => (
                      <option key={date.key} value={date.key}>
                        {date.label}
                      </option>
                    ))}
                  </FilterSelect>
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => openTimeline(timeline.key, direction === "asc" ? "desc" : "asc")}
                >
                  {direction === "asc" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                  {viewCopy(direction === "asc" ? "oldestFirst" : "newestFirst")}
                </Button>
              </div>
            ) : null}
            {cardView ? (
              <div className="flex flex-wrap items-center gap-2">
                {displayedColumns
                  .filter((col) => col.sortable)
                  .map((col) => (
                    <Button
                      key={col.key}
                      size="sm"
                      variant="ghost"
                      aria-label={tableSortLabel(col.label, locale)}
                      onClick={() => router.push(sortHref(col.key))}
                    >
                      {col.label}
                      {sort === col.key ? (
                        direction === "asc" ? (
                          <ArrowUp aria-hidden />
                        ) : (
                          <ArrowDown aria-hidden />
                        )
                      ) : (
                        <ArrowUpDown aria-hidden />
                      )}
                    </Button>
                  ))}
              </div>
            ) : null}
            {columnScope ? (
              <>
                {groupable.length ? (
                  <label className="flex min-w-0 items-center gap-2 text-13 text-muted" title={groupCopy("help")}>
                    <span className="max-md:sr-only">{groupCopy("label")}</span>
                    <FilterSelect
                      value={grouping ?? ""}
                      onChange={(event) => {
                        const next = new URLSearchParams(params.toString());
                        if (event.target.value) next.set(GROUP_KEY, event.target.value);
                        else next.delete(GROUP_KEY);
                        router.replace(`${pathname}?${next}`, { scroll: false });
                      }}
                    >
                      <option value="">{groupCopy("none")}</option>
                      {groupable.map((column) => (
                        <option key={column.key} value={column.key}>
                          {column.label}
                        </option>
                      ))}
                    </FilterSelect>
                    {grouping ? <span>{groupCopy("page")}</span> : null}
                  </label>
                ) : null}
                <div className="flex flex-wrap items-center gap-1 md:ms-auto">
                  <RecordTableFocusToggle />
                  {exportPath && exportableColumns.length ? (
                    <div className="hidden md:block">
                      <ExportMatchingRecords
                        href={exportPath}
                        count={total}
                        columns={exportableColumns}
                        skipped={desktopColumns.length - exportableColumns.length}
                      />
                    </div>
                  ) : null}
                  <RecordColumnVisibility
                    key={columnScope}
                    scope={columnScope}
                    hasCustomWidths={widths.size > 0}
                    restoreWidths={restoreWidths}
                    fitWidths={cardView || timeline || !rows.length ? undefined : fitWidths}
                    workspaceDefaults={workspaceDefaults}
                    {...visibility}
                  />
                </div>
              </>
            ) : null}
          </div>
        ) : null}
        {selectable && selectedIds.length > 0 ? (
          <div
            className="flex flex-wrap items-center gap-2 border-b border-border bg-primary-soft/40 px-4 py-2 text-sm"
            role="region"
            aria-label={t("actions")}
          >
            <span className="font-medium">{t("selected", { count: selectedIds.length })}</span>
            <span className="text-xs text-muted">
              {allMatching ? bulkCopy("allMatching") : ar ? "من الصفحة الحالية فقط" : "Current page only"}
            </span>
            {canMatchAll && !allMatching ? (
              total <= bulkSelectionLimit ? (
                <Button type="button" size="sm" variant="link" disabled={pending} onClick={selectMatching}>
                  {bulkCopy("selectAll", { count: total })}
                </Button>
              ) : (
                <span className="text-xs text-muted">{bulkCopy("tooMany", { limit: bulkSelectionLimit })}</span>
              )
            ) : null}
            {pending ? (
              <span role="status" className="text-xs text-muted">
                {bulkCopy("working")}
              </span>
            ) : null}
            {exportPath ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={exportSelected}
                disabled={pending || selectedIds.length > selectedExportLimit}
              >
                <Download aria-hidden />
                {ar ? "تصدير المحدد" : "Export selected"}
              </Button>
            ) : null}
            {exportPath && selectedIds.length > selectedExportLimit ? (
              <span className="text-xs text-muted">
                {ar ? "حدد حتى 100 صف للتصدير." : "Select up to 100 rows to export."}
              </span>
            ) : null}
            {bulkActions
              ?.filter((a) => !allMatching || !a.pageOnly)
              .map((a) => (
                <Button
                  key={a.key}
                  size="sm"
                  variant={a.destructive ? "danger-outline" : "outline"}
                  disabled={pending}
                  onClick={() => {
                    if (a.options || a.confirm) {
                      setDialogValue("");
                      setDialog(a);
                    } else runBulk(a);
                  }}
                >
                  {a.label}
                </Button>
              ))}
            <Button size="sm" variant="ghost" onClick={() => setSelection({})}>
              {t("cancel")}
            </Button>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <EmptyState title={emptyTitle} body={emptyBody} action={emptyAction} />
        ) : timeline ? (
          <ol aria-label={viewCopy("timeline")} className="min-w-0 space-y-6 p-4">
            {recordTimelineDays(rows, timeline.key, timezone).map(({ day, value, rows: entries }, index) => {
              const primary = displayedColumns.find((column) => column.type === "link") ?? displayedColumns[0];
              const rest = displayedColumns
                .filter(({ key }) => key !== primary?.key && key !== timeline.key)
                .slice(0, 4);
              return (
                <li key={(day ?? "none") + index} className="min-w-0">
                  <h3 className="mb-2 text-sm font-semibold">
                    {day ? (
                      <time dateTime={day}>{formatDate(value, formatLocale, timezone)}</time>
                    ) : (
                      viewCopy("noDate", { field: timeline.label })
                    )}
                  </h3>
                  <ul className="space-y-3 border-s-2 border-border ps-4">
                    {entries.map((row) => {
                      const at = String(row[timeline.key] ?? "");
                      return (
                        <li
                          key={row.id}
                          className={cn(
                            "relative min-w-0 rounded-xl border border-border bg-surface p-3",
                            selection[row.id] && "border-primary bg-primary-soft/30",
                          )}
                        >
                          <span
                            aria-hidden
                            className="absolute -start-[23px] top-5 size-3 rounded-full border-2 border-surface bg-primary"
                          />
                          <div className="flex min-w-0 items-start gap-3">
                            {selectable ? (
                              <Checkbox
                                checked={Boolean(selection[row.id])}
                                onCheckedChange={(v) => setSelection((s) => ({ ...s, [row.id]: Boolean(v) }))}
                                aria-label={selectRowLabel(row)}
                              />
                            ) : null}
                            <div className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                              {primary ? renderCell(primary, row, formatLocale, timezone, true, desktopPreview) : null}
                            </div>
                            {at.length > 10 ? (
                              <time dateTime={at} className="tabular shrink-0 pt-1 text-xs text-muted">
                                {formatDate(at, formatLocale, timezone, { hour: "2-digit", minute: "2-digit" })}
                              </time>
                            ) : null}
                          </div>
                          {rest.length ? (
                            <dl className="mt-2 grid min-w-0 grid-cols-2 gap-3 text-xs lg:grid-cols-4">
                              {rest.map((column) => (
                                <div key={column.key} className="min-w-0">
                                  <dt className="text-muted">{column.label}</dt>
                                  <dd className="mt-0.5 [overflow-wrap:anywhere]">
                                    {renderCell(column, row, formatLocale, timezone, true)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ol>
        ) : cardView ? (
          <>
            {selectable ? (
              <div className="flex items-center gap-2 border-b border-border px-4 py-2">
                <Checkbox
                  checked={selectedIds.length === rows.length ? true : selectedIds.length ? "indeterminate" : false}
                  onCheckedChange={(value) =>
                    setSelection(value ? Object.fromEntries(rows.map(({ id }) => [id, true])) : {})
                  }
                  aria-label={selectPageLabel}
                />
                <span className="text-xs text-muted">{selectPageLabel}</span>
              </div>
            ) : null}
            <ul
              aria-label={viewCopy("cards")}
              className="grid min-w-0 grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3"
            >
              {rows.map((row) => {
                const primary = displayedColumns.find((column) => column.type === "link") ?? displayedColumns[0];
                const rest = displayedColumns.filter((column) => column.key !== primary?.key);
                const heading = groupHeading(row.id);
                return (
                  <Fragment key={row.id}>
                    {heading ? <li className="col-span-full pt-1">{heading}</li> : null}
                    <li
                      className={cn(
                        "min-w-0 rounded-xl border border-border bg-surface p-4",
                        selection[row.id] && "border-primary bg-primary-soft/30",
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3 border-b border-border pb-3">
                        {selectable ? (
                          <Checkbox
                            checked={Boolean(selection[row.id])}
                            onCheckedChange={(v) => setSelection((s) => ({ ...s, [row.id]: Boolean(v) }))}
                            aria-label={selectRowLabel(row)}
                          />
                        ) : null}
                        {primary ? (
                          <div className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
                            {renderCell(primary, row, formatLocale, timezone, true, desktopPreview)}
                          </div>
                        ) : null}
                      </div>
                      <dl className="mt-3 grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 text-xs">
                        {rest.map((column) => (
                          <div key={column.key} className="min-w-0">
                            <dt className="text-muted">{column.label}</dt>
                            <dd className="mt-1 text-sm [overflow-wrap:anywhere]">
                              {renderCell(column, row, formatLocale, timezone, true)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  </Fragment>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <div
              ref={scrollRef}
              className={cn(
                "hidden overflow-x-auto md:block",
                stickyHeader &&
                  "max-h-[min(65dvh,42rem)] scroll-pt-16 overflow-auto overscroll-contain focus-visible:-outline-offset-2",
              )}
              tabIndex={stickyHeader ? 0 : undefined}
              role={stickyHeader ? "region" : undefined}
              aria-label={stickyHeader ? (ar ? "جدول سجلات قابل للتمرير" : "Scrollable record table") : undefined}
            >
              <table
                ref={tableRef}
                className={cn("w-full text-sm", resized && "table-fixed")}
                style={resized ? { width: exact ? tableFloor : `max(100%, ${tableFloor}px)` } : undefined}
              >
                {resized ? (
                  <colgroup>
                    {selectable ? <col style={{ width: selectWidth }} /> : null}
                    {desktopColumns.map(({ key }) => (
                      <col key={key} style={{ width: widths.get(key) }} />
                    ))}
                    {frozenActions ? <col style={{ width: actionsWidth }} /> : null}
                  </colgroup>
                ) : null}
                <thead className="bg-surface-muted text-xs text-muted">
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id}>
                      {hg.headers.map((h) => {
                        const meta = h.column.columnDef.meta as ColumnSpec | undefined;
                        return (
                          <th
                            key={h.id}
                            scope="col"
                            data-column={meta?.key}
                            aria-label={meta?.label}
                            aria-sort={meta?.sortable && sort === meta.key ? tableSortState(direction) : undefined}
                            className={cn(
                              "px-4 text-start font-semibold whitespace-nowrap",
                              headingPadding,
                              h.id === "_select" && "w-10",
                              columnScope && meta && !edge(h.id, true) && !stickyHeader && "relative",
                              stickyHeader &&
                                "sticky top-0 z-20 bg-surface-muted shadow-[inset_0_-1px_var(--color-border)]",
                              meta?.align === "end" && "text-end",
                              edge(h.id, true),
                              stickyHeader && edge(h.id, true) && "z-30",
                            )}
                          >
                            {resized && meta ? (
                              <div className="overflow-hidden [&>button]:max-w-full [&>button]:whitespace-normal">
                                {flexRender(h.column.columnDef.header, h.getContext())}
                              </div>
                            ) : (
                              flexRender(h.column.columnDef.header, h.getContext())
                            )}
                            {columnScope && meta ? (
                              <RecordResizeHandle
                                key={columnScope + ":" + meta.key}
                                label={meta.label}
                                arabic={locale === "ar"}
                                width={widths.get(meta.key)}
                                onSave={(width) => saveWidth(meta.key, width)}
                              />
                            ) : null}
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-border">
                  {table.getRowModel().rows.map((row) => (
                    <Fragment key={row.id}>
                      {headings?.has(row.id) ? (
                        <tr className="bg-surface-muted/60">
                          <th scope="rowgroup" colSpan={row.getVisibleCells().length} className="px-4 py-2 text-start">
                            {groupHeading(row.id)}
                          </th>
                        </tr>
                      ) : null}
                      <tr
                        className={cn(
                          "group/record-row transition-colors hover:bg-surface-muted/50",
                          row.getIsSelected() && "bg-primary-soft/30",
                        )}
                      >
                        {row.getVisibleCells().map((cell) => {
                          const meta = cell.column.columnDef.meta as ColumnSpec | undefined;
                          return (
                            <td
                              key={cell.id}
                              className={cn(
                                "max-w-72 px-4 align-middle",
                                (resized || wrapText) && "[overflow-wrap:anywhere]",
                                wrapText && !resized && meta && "min-w-32",
                                rowPadding,
                                meta?.align === "end" && "text-end",
                                edge(cell.column.id, false),
                              )}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          );
                        })}
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <ScrollColumns
              viewport={scrollRef}
              watch={desktopColumns.map(({ key }) => key).join("|")}
              className="hidden border-t-0 border-b md:flex"
            />
            {selectable ? (
              <div className="flex items-center gap-2 border-b border-border px-4 py-2 md:hidden">
                <Checkbox
                  checked={selectedIds.length === rows.length ? true : selectedIds.length ? "indeterminate" : false}
                  onCheckedChange={(value) =>
                    setSelection(value ? Object.fromEntries(rows.map(({ id }) => [id, true])) : {})
                  }
                  aria-label={selectPageLabel}
                />
                <span className="text-xs text-muted">{selectPageLabel}</span>
              </div>
            ) : null}
            <ul className="divide-y divide-border md:hidden">
              {rows.map((row) => {
                const [primary, ...rest] = displayedColumns;
                const heading = groupHeading(row.id);
                return (
                  <Fragment key={row.id}>
                    {heading ? <li className="bg-surface-muted/60 px-4 py-2">{heading}</li> : null}
                    <li className={cn("flex gap-3 px-4", headingPadding)}>
                      {selectable ? (
                        <Checkbox
                          checked={Boolean(selection[row.id])}
                          onCheckedChange={(v) => setSelection((s) => ({ ...s, [row.id]: Boolean(v) }))}
                          aria-label={selectRowLabel(row)}
                        />
                      ) : null}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        {primary ? (
                          <div className={cn("text-sm", wrapText && "[overflow-wrap:anywhere]")}>
                            {renderCell(primary, row, formatLocale, timezone, wrapText, mobilePreview)}
                          </div>
                        ) : null}
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                          {rest
                            .filter((c) => !c.hideOnMobile)
                            .slice(0, 4)
                            .map((c) => (
                              <div key={c.key} className="min-w-0">
                                <dt className="text-subtle">{c.label}</dt>
                                <dd
                                  className={
                                    wrapText
                                      ? "[overflow-wrap:anywhere]"
                                      : "truncate [&>bdi]:block [&>bdi]:truncate rtl:[&>bdi]:text-right"
                                  }
                                >
                                  {renderCell(c, row, formatLocale, timezone, wrapText)}
                                </dd>
                              </div>
                            ))}
                        </dl>
                      </div>
                    </li>
                  </Fragment>
                );
              })}
            </ul>
          </>
        )}
        {paginate && total > 0 ? <Pagination page={page} pageSize={pageSize} total={total} /> : null}

        <Modal
          open={Boolean(dialog && selectedIds.length)}
          onOpenChange={(o) => !o && setDialog(null)}
          size="sm"
          title={dialog?.label ?? ""}
          description={
            dialog
              ? [dialog.confirm, bulkCopy("affects", { count: selectedIds.length })].filter(Boolean).join(" ")
              : undefined
          }
          footer={
            <>
              <Button variant="outline" onClick={() => setDialog(null)}>
                {t("cancel")}
              </Button>
              <Button
                variant={dialog?.destructive ? "danger" : "primary"}
                loading={pending}
                disabled={Boolean(dialog?.options) && !dialogValue}
                onClick={() => dialog && runBulk(dialog, dialogValue || undefined)}
              >
                {t("apply")}
              </Button>
            </>
          }
        >
          {dialog?.options ? (
            <Select
              options={dialog.options}
              placeholder={dialog.optionLabel ?? dialog.label}
              value={dialogValue}
              onChange={(e) => setDialogValue(e.target.value)}
              aria-label={dialog.optionLabel ?? dialog.label}
            />
          ) : null}
        </Modal>
      </RecordTableFocusFrame>
    </RowQuickEdit>
  );
}
