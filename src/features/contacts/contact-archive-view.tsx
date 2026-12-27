import "server-only";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { AdminListPagination } from "@/components/platform/admin-list-controls";
import { OptimusTable } from "@/components/platform/optimus-table";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { Link } from "@/i18n/navigation";
import { parseListParams, type SearchParams } from "@/lib/list-params";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import {
  archiveBlock,
  archiveDirectoryEntity,
  archiveDirectoryLocale,
  archiveRevision,
  contactArchiveState,
  type ContactArchiveState,
  type ArchiveDirectory,
} from "./contact-archive-model";
import { DirectoryArchiveButton } from "./contact-archive-controls";

const projection = z.object({
  total: z.number().int().nonnegative(),
  rows: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string().nullable(),
        archived_at: archiveRevision,
        revision: archiveRevision,
        blocked: archiveBlock.nullable(),
      }),
    )
    .max(100),
});

export async function loadDirectoryArchiveState(ctx: WorkspaceContext, directory: ArchiveDirectory, id: string) {
  const db = await createClient();
  const { data, error } = await db.rpc(
    directory === "contacts"
      ? "workspace_contact_archive_state"
      : directory === "companies"
        ? "workspace_company_archive_state"
        : "workspace_lead_archive_state",
    { p_org: ctx.organization.id, p_id: id },
  );
  return error ? null : (contactArchiveState.safeParse(data).data ?? null);
}

export async function DirectoryArchiveLink({ ctx, directory }: { ctx: WorkspaceContext; directory: ArchiveDirectory }) {
  if (
    ["archive", "archived_at", "id", "updated_at"].some(
      (key) => fieldAccess(ctx, archiveDirectoryEntity(directory), key) === "hidden",
    )
  )
    return null;
  const t = await getTranslations(archiveDirectoryLocale(directory));
  return (
    <Link href={"/app/" + directory + "?view=archived"} className={buttonClass("outline", "sm")}>
      {t("open")}
    </Link>
  );
}

export async function DirectoryArchiveDetail({
  directory,
  ctx,
  id,
  state,
}: {
  directory: ArchiveDirectory;
  ctx: WorkspaceContext;
  id: string;
  state: ContactArchiveState | null;
}) {
  if (!state) return null;
  const t = await getTranslations(archiveDirectoryLocale(directory));
  return (
    <>
      {state.archived_at ? <Badge>{t("archived")}</Badge> : null}
      {state.can_change && !state.blocked ? (
        <DirectoryArchiveButton
          directory={directory}
          organizationId={ctx.organization.id}
          id={id}
          revision={state.revision}
          archived={Boolean(state.archived_at)}
        />
      ) : null}
      {state.blocked ? <span className="text-xs text-muted">{t("blocked_" + state.blocked)}</span> : null}
    </>
  );
}

export async function ArchivedDirectoryView({
  ctx,
  params,
  directory,
}: {
  ctx: WorkspaceContext;
  params: SearchParams;
  directory: ArchiveDirectory;
}) {
  const [t, tc, locale, db] = await Promise.all([
    getTranslations(archiveDirectoryLocale(directory)),
    getTranslations("common"),
    getLocale(),
    createClient(),
  ]);
  const list = parseListParams(params, { sortable: ["archived_at"], defaultSort: "archived_at" });
  const { data, error } = await db.rpc(
    directory === "contacts"
      ? "workspace_archived_contacts"
      : directory === "companies"
        ? "workspace_archived_companies"
        : "workspace_archived_leads",
    {
      p_org: ctx.organization.id,
      p_offset: list.from,
      p_limit: list.pageSize,
    },
  );
  const parsed = projection.safeParse(data);
  return (
    <>
      <OptimusCommercialHeader
        list
        area="organizations"
        title={t("open")}
        description={t("description")}
        actions={
          <Link href={"/app/" + directory} className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
      {error || !parsed.success ? (
        <ErrorState title={t("unavailable")} />
      ) : (
        <OptimusTable
          adjustable
          id={"workspace-archived-" + directory}
          columns={[
            { key: "name", label: tc("name"), required: true },
            { key: "archivedAt", label: t("archivedAt") },
            { key: "actions", label: tc("actions"), required: true },
          ]}
          labels={{ columns: tc("tableColumns"), reset: tc("reset"), empty: t("empty") }}
          rows={parsed.data.rows.map((row) => ({
            key: row.id,
            cells: {
              name: (
                <Link href={"/app/" + directory + "/" + row.id} className="text-primary hover:underline">
                  <bdi>{row.name ?? t("nameRestricted")}</bdi>
                </Link>
              ),
              archivedAt: (
                <time dateTime={row.archived_at}>
                  {formatDateTime(row.archived_at, locale, ctx.organization.timezone)}
                </time>
              ),
              actions: row.blocked ? (
                <span className="text-xs text-muted">{t("blocked_" + row.blocked)}</span>
              ) : (
                <DirectoryArchiveButton
                  directory={directory}
                  organizationId={ctx.organization.id}
                  id={row.id}
                  revision={row.revision}
                  archived
                />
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

export async function loadContactArchiveState(ctx: WorkspaceContext, id: string) {
  return loadDirectoryArchiveState(ctx, "contacts", id);
}
export function ContactArchiveLink({ ctx }: { ctx: WorkspaceContext }) {
  return <DirectoryArchiveLink ctx={ctx} directory="contacts" />;
}
export function ContactArchiveDetail({
  ctx,
  id,
  state,
}: {
  ctx: WorkspaceContext;
  id: string;
  state: ContactArchiveState | null;
}) {
  return <DirectoryArchiveDetail ctx={ctx} directory="contacts" id={id} state={state} />;
}
export function ArchivedContactsView({ ctx, params }: { ctx: WorkspaceContext; params: SearchParams }) {
  return <ArchivedDirectoryView ctx={ctx} directory="contacts" params={params} />;
}
