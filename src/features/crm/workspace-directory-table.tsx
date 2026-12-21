"use client";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import { RecordTable } from "@/components/data-table/record-table";
import type { FilterSpec } from "@/components/data-table/table-toolbar";
import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { buttonClass } from "@/components/ui/button";
import { bulkCompanyAction, bulkContactAction } from "@/features/contacts/actions";
import { bulkProductAction } from "@/features/products/actions";

const handlers = { companies: bulkCompanyAction, contacts: bulkContactAction, products: bulkProductAction };
type Props = Omit<ComponentProps<typeof RecordTable>, "toolbar" | "onBulk"> & {
  entity: keyof typeof handlers;
  filters?: FilterSpec[];
  exportHref?: string;
};
export function WorkspaceDirectoryTable({ entity, filters, exportHref, ...table }: Props) {
  const t = useTranslations("common");
  const params = useSearchParams();
  const href = exportHref ? exportHref + (exportHref.includes("?") ? "&" : "?") + params.toString() : null;
  return (
    <RecordTable
      {...table}
      onBulk={table.bulkActions?.length ? handlers[entity] : undefined}
      toolbar={
        <div className="border-b border-border px-4 py-3">
          <AdminListToolbar filters={filters} resultCount={table.total}>
            {href ? (
              <a href={href} className={buttonClass("outline", "sm")}>
                <Download aria-hidden />
                {t("export")}
              </a>
            ) : null}
          </AdminListToolbar>
        </div>
      }
    />
  );
}
