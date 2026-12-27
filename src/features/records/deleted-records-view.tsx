import { getLocale, getTranslations } from "next-intl/server";
import { AdminListPagination } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { Link } from "@/i18n/navigation";
import { parseListParams, type SearchParams } from "@/lib/list-params";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { RestoreDeletedRecordButton } from "./deleted-record-restore-button";
import { deletedRecords, type RestorableTable } from "./deleted-records-model";

export async function DeletedRecordsLink({ table }: { table: RestorableTable }) {
  const t = await getTranslations("directoryRestore");
  return (
    <Link href={`/app/${table}?view=deleted`} className={buttonClass("outline")}>
      {t("open")}
    </Link>
  );
}

/** Records in this person's scope that were deleted but not erased, with a restore where nothing prevents it. */
export async function DeletedRecordsView({
  ctx,
  table,
  params,
}: {
  ctx: WorkspaceContext;
  table: RestorableTable;
  params: SearchParams;
}) {
  const [t, tc, locale, db] = await Promise.all([
    getTranslations("directoryRestore"),
    getTranslations("common"),
    getLocale(),
    createClient(),
  ]);
  const list = parseListParams(params, { sortable: ["deleted_at"], defaultSort: "deleted_at" });
  const { data, error } = await db.rpc("workspace_deleted_records", {
    p_org: ctx.organization.id,
    p_entity: table,
    p_offset: list.from,
    p_limit: list.pageSize,
  });
  const parsed = deletedRecords.safeParse(error ? null : data);
  return (
    <>
      <OptimusCommercialHeader
        list
        area="organizations"
        title={t(table)}
        description={t("recordsDescription")}
        actions={
          <Link href={`/app/${table}`} className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
      {!parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <OptimusTable
          adjustable
          id={`workspace-removed-${table}`}
          columns={[
            { key: "name", label: tc("name"), required: true },
            { key: "removedAt", label: t("removedAt") },
            { key: "actions", label: tc("actions"), required: true },
          ]}
          labels={{ columns: tc("tableColumns"), reset: tc("reset"), empty: t("empty") }}
          rows={parsed.data.rows.map((row) => ({
            key: row.id,
            cells: {
              name: row.name ? <bdi>{row.name}</bdi> : <span className="text-muted">{t("nameRestricted")}</span>,
              removedAt: (
                <time dateTime={row.deleted_at}>
                  {formatDateTime(row.deleted_at, locale, ctx.organization.timezone)}
                </time>
              ),
              actions: row.blocked ? (
                <span className="block max-w-xs text-xs text-muted">{t(`blocked_${row.blocked}`)}</span>
              ) : (
                <RestoreDeletedRecordButton organizationId={ctx.organization.id} table={table} id={row.id} />
              ),
            },
          }))}
          footer={
            parsed.data.total > 0 ? (
              <AdminListPagination total={parsed.data.total} page={list.page} pageSize={list.pageSize} />
            ) : undefined
          }
        />
      )}
    </>
  );
}
