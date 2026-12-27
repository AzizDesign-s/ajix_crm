"use client";

import { RecordTable, type BulkAction, type ColumnSpec } from "@/components/data-table/record-table";
import type { WorkspaceTableDefaults } from "@/components/data-table/workspace-table-default-controls";
import { WorkspaceListSavedView } from "@/components/data-table/workspace-list-view";
import { TableToolbar, type FilterSpec } from "@/components/data-table/table-toolbar";
import type { GroupedToolbarFilter } from "@/components/data-table/toolbar-active-filters-model";
import type { ReactNode } from "react";
import { bulkArchiveLeads } from "./lead-archive-action";
import { bulkTagRecords } from "@/features/records/bulk-directory-actions";
import { bulkLeadAction } from "./actions";

/** Client wrapper binding the generic table to the lead bulk action. */
export function LeadListView(props: {
  organizationId: string;
  rows: (Record<string, unknown> & { id: string })[];
  columns: ColumnSpec[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  direction: "asc" | "desc";
  bulkActions: BulkAction[];
  filters: FilterSpec[];
  filterGroups?: readonly GroupedToolbarFilter[];
  exportHref?: string;
  emptyTitle: string;
  emptyBody: string;
  emptyAction?: ReactNode;
  timezone: string;
  moreFilters?: ReactNode;
  columnScope?: string;
  workspaceDefaults?: WorkspaceTableDefaults;
  quickEdit?: boolean;
}) {
  return (
    <RecordTable
      key={
        props.bulkActions.some((action) => action.key === "archive")
          ? props.rows.map((row) => row.id + ":" + String(row.updated_at)).join("|")
          : undefined
      }
      allowCards
      selectedExportHref={props.exportHref}
      visibleLeadCsv={Boolean(props.exportHref)}
      rows={props.rows}
      columnScope={props.columnScope}
      workspaceDefaults={props.workspaceDefaults}
      quickEdit={props.quickEdit}
      columns={props.columns}
      total={props.total}
      page={props.page}
      pageSize={props.pageSize}
      sort={props.sort}
      direction={props.direction}
      bulkActions={props.bulkActions}
      matchTable="leads"
      onBulk={
        props.bulkActions.length
          ? (action, ids, value) =>
              action === "archive"
                ? bulkArchiveLeads(
                    props.organizationId,
                    ids.map((id) => ({ id, revision: props.rows.find((row) => row.id === id)?.updated_at })),
                  )
                : action === "tag_add" || action === "tag_remove"
                  ? bulkTagRecords("leads", ids, value, action === "tag_add")
                  : bulkLeadAction(action, ids, value)
          : undefined
      }
      emptyTitle={props.emptyTitle}
      emptyBody={props.emptyBody}
      emptyAction={props.emptyAction}
      timezone={props.timezone}
      toolbar={
        <TableToolbar
          filters={props.filters}
          filterGroups={props.filterGroups}
          exportHref={props.exportHref}
          exportCount={props.total}
          moreFilters={props.moreFilters}
        >
          {props.columnScope ? (
            <WorkspaceListSavedView
              scope={props.columnScope}
              entity="leads"
              sort={props.sort}
              direction={props.direction}
            />
          ) : null}
        </TableToolbar>
      }
    />
  );
}
