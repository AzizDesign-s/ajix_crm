"use client";
import type { ComponentProps, ReactNode } from "react";
import { RecordTable } from "@/components/data-table/record-table";
import { WorkspaceListSavedView } from "@/components/data-table/workspace-list-view";
import { ToolbarActiveFilters } from "@/components/data-table/toolbar-active-filters";
import type { GroupedToolbarFilter } from "@/components/data-table/toolbar-active-filters-model";
import type { FilterSpec } from "@/components/data-table/table-toolbar";
import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { ExportMatchingRecords } from "@/components/data-table/export-matching-records";
import { bulkCompanyAction, bulkContactAction } from "@/features/contacts/actions";
import { bulkArchiveDirectory, bulkTagRecords } from "@/features/records/bulk-directory-actions";
import { bulkProductAction } from "@/features/products/actions";

const handlers = { companies: bulkCompanyAction, contacts: bulkContactAction, products: bulkProductAction };
type Props = Omit<ComponentProps<typeof RecordTable>, "toolbar" | "onBulk"> & {
  entity: keyof typeof handlers;
  filters?: FilterSpec[];
  filterGroups?: readonly GroupedToolbarFilter[];
  toolbarExtra?: ReactNode;
  moreFilters?: ReactNode;
  exportHref?: string;
};
export function WorkspaceDirectoryTable({
  entity,
  filters,
  filterGroups,
  toolbarExtra,
  moreFilters,
  exportHref,
  ...table
}: Props) {
  return (
    <RecordTable
      selectedExportHref={exportHref}
      allowCards
      {...table}
      matchTable={entity}
      onBulk={
        table.bulkActions?.length
          ? (action, ids, value) =>
              action === "tag_add" || action === "tag_remove"
                ? bulkTagRecords(entity, ids, value, action === "tag_add")
                : action === "archive"
                  ? bulkArchiveDirectory(
                      entity,
                      ids.map((id) => ({ id, revision: table.rows.find((row) => row.id === id)?.updated_at })),
                    )
                  : handlers[entity](action, ids, value)
          : undefined
      }
      toolbar={
        <div className="space-y-2.5 px-4 pt-3 pb-2">
          <AdminListToolbar filters={filters} resultCount={table.total}>
            {table.columnScope ? (
              <WorkspaceListSavedView
                entity={entity}
                scope={table.columnScope}
                sort={table.sort}
                direction={table.direction}
              />
            ) : null}
            {moreFilters}
            {toolbarExtra}
            {exportHref ? <ExportMatchingRecords href={exportHref} count={table.total} /> : null}
          </AdminListToolbar>
          <ToolbarActiveFilters filters={filters} groups={filterGroups} />
        </div>
      }
    />
  );
}
