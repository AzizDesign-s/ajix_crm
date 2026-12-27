import { DirectoryArchiveDetail } from "@/features/contacts/contact-archive-view";
import type { ContactArchiveState } from "@/features/contacts/contact-archive-model";
import { WorkspaceRecordFavorite } from "@/components/shared/workspace-record-favorite";
import { recordRecentlyViewed } from "@/features/shell/actions";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { loadWorkspaceDirectory } from "./workspace-safe-directory-data";
import { WorkspaceSafeEdit } from "./workspace-safe-edit";
import { editableProjectedFields } from "./workspace-safe-edit-model";
import {
  maxSafePage,
  recordId,
  safeDirectoryPage,
  safePageSize,
  visibleDirectoryFields,
  type DirectoryEntity,
} from "./workspace-safe-directory-model";

export async function WorkspaceSafeDirectory({
  ctx,
  entity,
  id,
  page,
  related,
  contactArchive,
  companyArchive,
  leadArchive,
  leadView = "active",
  layout,
}: {
  ctx: WorkspaceContext;
  entity: DirectoryEntity;
  id?: string;
  page?: unknown;
  related?: ReactNode;
  contactArchive?: ContactArchiveState | null;
  companyArchive?: ContactArchiveState | null;
  leadArchive?: ContactArchiveState | null;
  leadView?: "active" | "converted" | "all";
  layout?: unknown;
}) {
  const t = await getTranslations("workspaceSafeDirectory");
  const nav = await getTranslations("nav");
  const viewCopy = await getTranslations("workspaceRecordLayout");
  const cards = !id && layout === "cards";
  const current = safeDirectoryPage(page);
  const path = "/app/" + entity;
  const offset = (current - 1) * safePageSize;
  const validId = id === undefined ? null : recordId.safeParse(id);
  const invalid = validId !== null && !validId.success;
  const result = invalid ? null : await loadWorkspaceDirectory(ctx, entity, id, offset, safePageSize, leadView);
  const editable =
    id &&
    !(entity === "contacts" && contactArchive?.archived_at) &&
    !(entity === "companies" && companyArchive?.archived_at) &&
    result?.success &&
    !(entity === "leads" && result.data.rows[0]?.archived_at !== null) &&
    result.data.rows[0]
      ? editableProjectedFields(ctx, entity, result.data.rows[0])
      : [];
  const kind = (
    { leads: "lead", contacts: "contact", companies: "company", deals: "deal", products: "product" } as const
  )[entity];
  if (id && !invalid && result?.success && result.data.rows[0]) void recordRecentlyViewed(kind, id);
  const pageHref = (n: number, useCards = cards) =>
    path +
    "?projectionPage=" +
    n +
    (entity === "leads" && leadView !== "active" ? "&view=" + leadView : "") +
    (useCards ? "&layout=cards" : "");
  return (
    <>
      <PageHeader
        title={typeof id === "string" ? t("detail", { area: nav(entity) }) : nav(entity)}
        description={t("description")}
        meta={<Badge>{t(editable.length ? "limited" : "readOnly")}</Badge>}
        actions={
          typeof id === "string" ? (
            <>
              {!invalid && result?.success && result.data.rows[0] ? (
                <>
                  <WorkspaceRecordFavorite kind={kind} id={id} />
                  {entity === "contacts" && (
                    <DirectoryArchiveDetail ctx={ctx} directory="contacts" id={id} state={contactArchive ?? null} />
                  )}
                  {entity === "leads" && (
                    <DirectoryArchiveDetail ctx={ctx} directory="leads" id={id} state={leadArchive ?? null} />
                  )}
                  {entity === "companies" && (
                    <DirectoryArchiveDetail ctx={ctx} directory="companies" id={id} state={companyArchive ?? null} />
                  )}
                </>
              ) : null}
              <Link href={path} className={buttonClass("outline")}>
                {t("back")}
              </Link>
            </>
          ) : canWrite(ctx, entity + ".create") ? (
            <Link href={path + "/new"} className={buttonClass("primary")}>
              {t("create")}
            </Link>
          ) : undefined
        }
      />
      <Card>
        <CardHeader
          title={t("visibleFields")}
          actions={
            !id ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label={viewCopy("title")}>
                <Link
                  href={pageHref(current, false)}
                  className={buttonClass(cards ? "outline" : "primary", "sm")}
                  aria-current={!cards ? "page" : undefined}
                >
                  {viewCopy("list")}
                </Link>
                <Link
                  href={pageHref(current, true)}
                  className={buttonClass(cards ? "primary" : "outline", "sm")}
                  aria-current={cards ? "page" : undefined}
                >
                  {viewCopy("cards")}
                </Link>
              </div>
            ) : undefined
          }
        />
        {invalid ? (
          <EmptyState title={t("missing")} />
        ) : !result?.success ? (
          <ErrorState title={t("unavailable")} />
        ) : (
          <>
            {!result.data.rows.length ? (
              <EmptyState title={id ? t("missing") : t("empty")} />
            ) : (
              <ul
                aria-label={cards ? viewCopy("cards") : undefined}
                className={
                  cards ? "grid min-w-0 grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3" : "divide-y divide-border"
                }
              >
                {result.data.rows.map((row) => {
                  const fields = visibleDirectoryFields(entity, row);
                  return (
                    <li
                      key={row.id}
                      className={cards ? "min-w-0 rounded-xl border border-border bg-surface" : undefined}
                    >
                      <CardBody className="grid gap-3 sm:px-6">
                        {!id && (
                          <Link
                            href={path + "/" + row.id}
                            className={buttonClass("outline", "sm", "justify-self-start")}
                          >
                            {t("view")}
                          </Link>
                        )}
                        {id && editable.length ? <WorkspaceSafeEdit entity={entity} id={id} fields={editable} /> : null}
                        {fields.length ? (
                          <dl
                            className={
                              cards
                                ? "grid min-w-0 grid-cols-2 gap-3"
                                : "grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3"
                            }
                          >
                            {fields.map(({ key, value }) => (
                              <div className="min-w-0" key={key}>
                                <dt className="text-xs text-muted">{t("fields." + key)}</dt>
                                <dd className="mt-1 text-sm break-words">
                                  <bdi>{typeof value === "boolean" ? t(value ? "yes" : "no") : value}</bdi>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className="text-sm text-muted">{t("noFields")}</p>
                        )}
                      </CardBody>
                    </li>
                  );
                })}
              </ul>
            )}
            {!id && (current > 1 || result.data.hasMore) && (
              <nav
                aria-label={t("pages")}
                className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-4 sm:px-6"
              >
                {current > 1 && (
                  <Link href={pageHref(current - 1)} className={buttonClass("outline", "sm")}>
                    {t("previous")}
                  </Link>
                )}
                {result.data.hasMore && current < maxSafePage && (
                  <Link href={pageHref(current + 1)} className={buttonClass("outline", "sm")}>
                    {t("next")}
                  </Link>
                )}
                {result.data.hasMore && current === maxSafePage && (
                  <span className="text-sm text-muted">{t("limit")}</span>
                )}
              </nav>
            )}
          </>
        )}
      </Card>
      {id && result?.success && result.data.rows.length ? (
        <div className="grid gap-4 xl:grid-cols-3">{related}</div>
      ) : null}
    </>
  );
}
