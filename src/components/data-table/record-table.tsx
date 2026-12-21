"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge, toneOf, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { EmptyState } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/errors";
import { cn, formatCurrency, formatDate, formatDateTime, formatNumber, formatRelative } from "@/lib/utils";
import { Pagination } from "./pagination";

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
  align?: "start" | "end";
};

export type BulkAction = {
  key: string;
  label: string;
  options?: Option[];
  optionLabel?: string;
  destructive?: boolean;
  confirm?: string;
};

type Row = Record<string, unknown> & { id: string };

function renderCell(col: ColumnSpec, row: Row, locale: string, tz: string): ReactNode {
  const value = row[col.key];
  const empty = value === null || value === undefined || value === "";
  switch (col.type) {
    case "link": {
      const href = col.hrefKey ? String(row[col.hrefKey] ?? "") : `${col.href ?? ""}/${row.id}`;
      return (
        <div className="min-w-0">
          <Link href={href} className="font-medium text-foreground hover:text-primary hover:underline">
            {empty ? "—" : String(value)}
          </Link>
          {col.subKey && row[col.subKey] ? (
            <p className="truncate text-xs text-muted">{String(row[col.subKey])}</p>
          ) : null}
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
        <span className="text-muted" title={value ? formatDateTime(value as string, locale, tz) : undefined}>
          {formatRelative(value as string, locale)}
        </span>
      );
    case "user":
      return empty ? (
        <span className="text-muted">—</span>
      ) : (
        <span className="flex items-center gap-2">
          <Avatar name={String(value)} size="xs" />
          <span className="truncate">{String(value)}</span>
        </span>
      );
    case "boolean":
      return value ? "✓" : "—";
    case "mono":
      return <span className="font-mono text-xs">{empty ? "—" : String(value)}</span>;
    default:
      return empty ? <span className="text-muted">—</span> : String(value);
  }
}

export function RecordTable({
  rows,
  columns,
  total,
  page,
  pageSize,
  sort,
  direction,
  bulkActions,
  onBulk,
  emptyTitle,
  emptyBody,
  emptyAction,
  timezone = "Asia/Dubai",
  toolbar,
  paginate = true,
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
  emptyTitle: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  timezone?: string;
  toolbar?: ReactNode;
  paginate?: boolean;
}) {
  const t = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<BulkAction | null>(null);
  const [dialogValue, setDialogValue] = useState("");
  const selectable = Boolean(bulkActions?.length && onBulk);

  const sortHref = (key: string) => {
    const next = new URLSearchParams(params.toString());
    const nextDir = sort === key && direction === "asc" ? "desc" : "asc";
    next.set("sort", key);
    next.set("dir", nextDir);
    return `${pathname}?${next.toString()}`;
  };

  const columnDefs = useMemo<ColumnDef<Row>[]>(() => {
    const defs: ColumnDef<Row>[] = columns.map((col) => ({
      id: col.key,
      header: () =>
        col.sortable ? (
          <button
            type="button"
            onClick={() => router.push(sortHref(col.key))}
            className="inline-flex items-center gap-1 hover:text-foreground"
            aria-label={`${col.label}: sort`}
          >
            {col.label}
            {sort === col.key ? (
              direction === "asc" ? (
                <ArrowUp className="size-3" />
              ) : (
                <ArrowDown className="size-3" />
              )
            ) : (
              <ArrowUpDown className="size-3 opacity-40" />
            )}
          </button>
        ) : (
          col.label
        ),
      cell: ({ row }) => renderCell(col, row.original, locale, timezone),
      meta: col,
    }));
    if (selectable) {
      defs.unshift({
        id: "_select",
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllRowsSelected() ? true : table.getIsSomeRowsSelected() ? "indeterminate" : false}
            onCheckedChange={(v) => table.toggleAllRowsSelected(Boolean(v))}
            aria-label="Select all"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(Boolean(v))}
            aria-label="Select row"
          />
        ),
      });
    }
    return defs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, sort, direction, locale, selectable, params]);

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

  const selectedIds = Object.keys(selection).filter((k) => selection[k]);

  const runBulk = (action: BulkAction, value?: string) => {
    if (!onBulk) return;
    startTransition(async () => {
      const result = await onBulk(action.key, selectedIds, value);
      if (result.ok) {
        toast.success(result.message ?? t("saved"));
        setSelection({});
        setDialog(null);
        router.refresh();
      } else toast.error(result.error);
    });
  };

  return (
    <div>
      {toolbar}
      {selectable && selectedIds.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 border-b border-border bg-primary-soft/40 px-4 py-2 text-sm"
          role="region"
          aria-label={t("actions")}
        >
          <span className="font-medium">{t("selected", { count: selectedIds.length })}</span>
          {bulkActions!.map((a) => (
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
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-surface-muted text-xs text-muted">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => {
                      const meta = h.column.columnDef.meta as ColumnSpec | undefined;
                      return (
                        <th
                          key={h.id}
                          scope="col"
                          aria-sort={
                            meta && sort === meta.key ? (direction === "asc" ? "ascending" : "descending") : undefined
                          }
                          className={cn(
                            "px-4 py-3 text-start font-semibold whitespace-nowrap",
                            h.id === "_select" && "w-10",
                            meta?.align === "end" && "text-end",
                          )}
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-border">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className={cn(
                      "transition-colors hover:bg-surface-muted/50",
                      row.getIsSelected() && "bg-primary-soft/30",
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const meta = cell.column.columnDef.meta as ColumnSpec | undefined;
                      return (
                        <td
                          key={cell.id}
                          className={cn("max-w-72 px-4 py-2.5 align-middle", meta?.align === "end" && "text-end")}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-border md:hidden">
            {rows.map((row) => {
              const [primary, ...rest] = columns;
              return (
                <li key={row.id} className="flex gap-3 px-4 py-3">
                  {selectable ? (
                    <Checkbox
                      checked={Boolean(selection[row.id])}
                      onCheckedChange={(v) => setSelection((s) => ({ ...s, [row.id]: Boolean(v) }))}
                      aria-label="Select row"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {primary ? <div className="text-sm">{renderCell(primary, row, locale, timezone)}</div> : null}
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      {rest
                        .filter((c) => !c.hideOnMobile)
                        .slice(0, 4)
                        .map((c) => (
                          <div key={c.key} className="min-w-0">
                            <dt className="text-subtle">{c.label}</dt>
                            <dd className="truncate">{renderCell(c, row, locale, timezone)}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {paginate && total > 0 ? <Pagination page={page} pageSize={pageSize} total={total} /> : null}

      <Modal
        open={Boolean(dialog)}
        onOpenChange={(o) => !o && setDialog(null)}
        size="sm"
        title={dialog?.label ?? ""}
        description={dialog?.confirm}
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
    </div>
  );
}
