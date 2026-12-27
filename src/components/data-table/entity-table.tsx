"use client";

import type { ReactNode } from "react";
import { bulkCompanyAction, bulkContactAction } from "@/features/contacts/actions";
import { bulkDealAction } from "@/features/deals/actions";
import { bulkProductAction } from "@/features/products/actions";
import { RecordTable, type BulkAction, type ColumnSpec } from "./record-table";
import type { WorkspaceTableDefaults } from "./workspace-table-default-controls";
import { TableToolbar, type FilterSpec } from "./table-toolbar";
import type { GroupedToolbarFilter } from "./toolbar-active-filters-model";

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
  filterGroups?: readonly GroupedToolbarFilter[];
  exportHref?: string;
  emptyTitle: string;
  emptyBody?: string;
  emptyAction?: ReactNode;
  timezone: string;
  searchable?: boolean;
  toolbarExtra?: ReactNode;
  moreFilters?: ReactNode;
  columnScope?: string;
  workspaceDefaults?: WorkspaceTableDefaults;
  paginate?: boolean;
  quickEdit?: boolean;
}) {
  const handler = props.entity === "none" ? undefined : HANDLERS[props.entity];
  return (
    <RecordTable
      allowCards
      selectedExportHref={props.exportHref}
      rows={props.rows}
      columns={props.columns}
      total={props.total}
      page={props.page}
      pageSize={props.pageSize}
      sort={props.sort}
      direction={props.direction}
      bulkActions={props.bulkActions}
      matchTable={props.entity === "none" ? undefined : props.entity}
      onBulk={props.bulkActions?.length ? handler : undefined}
      emptyTitle={props.emptyTitle}
      emptyBody={props.emptyBody}
      emptyAction={props.emptyAction}
      timezone={props.timezone}
      paginate={props.paginate}
      quickEdit={props.quickEdit}
      columnScope={props.columnScope}
      workspaceDefaults={props.workspaceDefaults}
      toolbar={
        props.searchable === false &&
        !props.filters?.length &&
        !props.filterGroups?.length &&
        !props.exportHref ? undefined : (
          <TableToolbar
            filters={props.filters}
            filterGroups={props.filterGroups}
            exportHref={props.exportHref}
            exportCount={props.total}
            searchable={props.searchable !== false}
            moreFilters={props.moreFilters}
          >
            {props.toolbarExtra}
          </TableToolbar>
        )
      }
    />
  );
}
