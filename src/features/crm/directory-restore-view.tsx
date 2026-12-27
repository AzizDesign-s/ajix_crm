import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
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
import { RestoreDirectoryRecordButton } from "./directory-restore-controls";

const projection = z.object({
  total: z.number().int().nonnegative(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      deleted_at: z.string(),
      blocked: z.enum(["owner", "parent", "source", "access"]).nullable(),
    }),
  ),
});

export async function DeletedDirectoryLink({ entity }: { entity: "contacts" | "companies" }) {
  const t = await getTranslations("directoryRestore");
  return (
    <Link href={`/app/${entity}?view=deleted`} className={buttonClass("outline", "sm")}>
      {t("open")}
    </Link>
  );
}

export async function DeletedDirectoryView({
  ctx,
  entity,
  params,
}: {
  ctx: WorkspaceContext;
  entity: "contacts" | "companies";
  params: SearchParams;
}) {
  const [t, tc, locale, supabase] = await Promise.all([
    getTranslations("directoryRestore"),
    getTranslations("common"),
    getLocale(),
    createClient(),
  ]);
  const list = parseListParams(params, { sortable: ["deleted_at"], defaultSort: "deleted_at" });
  const { data, error } = await supabase.rpc("workspace_deleted_directory", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_offset: list.from,
    p_limit: list.pageSize,
  });
  const parsed = projection.safeParse(data);
  return (
    <>
      <OptimusCommercialHeader
        list
        area="organizations"
        title={t(entity)}
        description={t("description")}
        actions={
          <Link href={`/app/${entity}`} className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
      {error || !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <OptimusTable
          adjustable
          id={`workspace-removed-${entity}`}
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
                <RestoreDirectoryRecordButton organizationId={ctx.organization.id} entity={entity} id={row.id} />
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
