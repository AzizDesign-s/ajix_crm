"use client";

import { RecordTable, type BulkAction, type ColumnSpec } from "@/components/data-table/record-table";
import { TableToolbar, type FilterSpec } from "@/components/data-table/table-toolbar";
import type { ReactNode } from "react";
import { bulkLeadAction } from "./actions";

/** Client wrapper binding the generic table to the lead bulk action. */
export function LeadListView(props: {
  rows: (Record<string, unknown> & { id: string })[];
  columns: ColumnSpec[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  direction: "asc" | "desc";
  bulkActions: BulkAction[];
  filters: FilterSpec[];
  exportHref?: string;
  emptyTitle: string;
  emptyBody: string;
  emptyAction?: ReactNode;
  timezone: string;
  toolbarExtra?: ReactNode;
}) {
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
      onBulk={props.bulkActions.length ? bulkLeadAction : undefined}
      emptyTitle={props.emptyTitle}
      emptyBody={props.emptyBody}
      emptyAction={props.emptyAction}
      timezone={props.timezone}
      toolbar={
        <TableToolbar filters={props.filters} exportHref={props.exportHref}>
          {props.toolbarExtra}
        </TableToolbar>
      }
    />
  );
}
