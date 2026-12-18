"use client";

import type { ReactNode } from "react";
import { bulkCompanyAction, bulkContactAction } from "@/features/contacts/actions";
import { bulkDealAction } from "@/features/deals/actions";
import { bulkProductAction } from "@/features/products/actions";
import { RecordTable, type BulkAction, type ColumnSpec } from "./record-table";
import { TableToolbar, type FilterSpec } from "./table-toolbar";

const HANDLERS = {
  contacts: bulkContactAction,
  companies: bulkCompanyAction,
  deals: bulkDealAction,
  products: bulkProductAction,
} as const;

/** Generic list view for owner-scoped entities with server-side pagination and bulk actions. */
export function EntityTable(props: {
  entity: keyof typeof HANDLERS | "none";
  rows: (Record<string, unknown> & { id: string })[];
  columns: ColumnSpec[];
  total: number;
  page: number;
  pageSize: number;
  sort?: string;
  direction?: "asc" | "desc";
  bulkActions?: BulkAction[];
  filters?: FilterSpec[];
  exportHref?: string;
  emptyTitle: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  timezone: string;
  searchable?: boolean;
  toolbarExtra?: ReactNode;
  paginate?: boolean;
}) {
  const handler = props.entity === "none" ? undefined : HANDLERS[props.entity];
  return (
    <RecordTable
      rows={props.rows}
      columns={props.columns}
      total={props.total}
      page={props.page}
      pageSize={props.pageSize}
      sort={props.sort}
      direction={props.direction}
      bulkActions={props.bulkActions}
      onBulk={props.bulkActions?.length ? handler : undefined}
      emptyTitle={props.emptyTitle}
      emptyBody={props.emptyBody}
      emptyAction={props.emptyAction}
      timezone={props.timezone}
      paginate={props.paginate}
      toolbar={
        props.searchable === false && !props.filters?.length && !props.exportHref ? undefined : (
          <TableToolbar filters={props.filters} exportHref={props.exportHref} searchable={props.searchable !== false}>
            {props.toolbarExtra}
          </TableToolbar>
        )
      }
    />
  );
}
