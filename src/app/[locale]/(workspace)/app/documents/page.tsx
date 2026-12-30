import { File, FileImage, FileSpreadsheet, FileText, Search } from "lucide-react";
import { WorkspaceDocumentPreview } from "@/features/records/workspace-document-preview";
import { workspaceDocumentPreviewType } from "@/features/records/workspace-document-preview-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  documentSearch,
  documentExactId,
  documentSearchPattern,
  documentListHref,
} from "@/features/records/workspace-document-search";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card, CardBody } from "@/components/ui/card";
import { ErrorState, EmptyState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { WorkspaceDocumentMetadata } from "@/features/records/workspace-document-metadata";
import { WorkspaceDocumentDownload } from "@/features/records/workspace-document-download";
import {
  availableDocumentKinds,
  documentKind,
  documentMaxPage,
  documentPage,
  documentPageSize,
  documentParentFilter,
  uploadDocumentKinds,
} from "@/features/records/workspace-documents";
import { UploadDocument } from "@/features/records/upload-document";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { go } from "@/lib/auth/redirect";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("workspaceDocuments");
  return { title: t("title") };
}

export default async function WorkspaceDocuments({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await getWorkspace();
  const kinds = availableDocumentKinds(ctx);
  if (!kinds.length) return go("/unauthorized");

  const uploadKinds = uploadDocumentKinds(ctx);
  const { locale } = await params;
  const t = await getTranslations("workspaceDocuments");
  const tf = await getTranslations("workspaceDocumentSearch");
  const paramsInput = await searchParams;
  const term = documentSearch(paramsInput.q);
  const id = documentExactId(paramsInput.document);
  const valid = term !== null && id !== null;
  const page = id ? 1 : documentPage(first(paramsInput.page));
  const start = (page - 1) * documentPageSize;
  const db = await createClient();
  // Attachment RLS checks the user's current parent record scope (and excludes deleted parents).
  let lookup = db
    .from("attachments")
    .select(
      "id,file_name,mime_type,size_bytes,created_at,lead_id,contact_id,company_id,deal_id,quotation_id,product_id",
    )
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .or(documentParentFilter(kinds))
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + documentPageSize);
  if (term) lookup = lookup.ilike("file_name", documentSearchPattern(term));
  if (id) lookup = lookup.eq("id", id);
  const result = valid ? await lookup : { data: [], error: null };
  const rows = (result.data ?? []).slice(0, documentPageSize);
  const hasMore = (result.data?.length ?? 0) > documentPageSize;

  return (
    <OptimusCreateFrame title={t("title")} description={t("description")}>
      <Card>
        <CardBody>
          {uploadKinds.length ? (
            <div className="mb-4">
              <UploadDocument kinds={uploadKinds} />
            </div>
          ) : null}
          <form method="get" className="mb-4 flex flex-wrap items-center gap-2 border-b border-border pb-4">
            <label className="relative min-w-48 flex-1 sm:max-w-md">
              <span className="sr-only">{tf("search")}</span>
              <Search
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              />
              <Input className="ps-9" name="q" defaultValue={term ?? ""} maxLength={80} placeholder={tf("search")} />
            </label>
            <Button type="submit" variant="outline">
              {tf("apply")}
            </Button>
            {paramsInput.q || paramsInput.document ? (
              <Link href="/app/documents" className={buttonClass("ghost")}>
                {tf("clear")}
              </Link>
            ) : null}
          </form>
          {!valid ? (
            <p role="alert" className="text-sm text-warning">
              {tf("invalid")}
            </p>
          ) : result.error ? (
            <ErrorState title={t("loadError")} />
          ) : !rows.length ? (
            <EmptyState title={t("empty")} />
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((row) => {
                const kind = documentKind(row);
                if (!kind || !kinds.includes(kind)) return null;
                return (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                    <div className="flex min-w-0 flex-1 basis-52 items-start gap-3">
                      <span
                        aria-hidden
                        className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-sunken text-muted [&_svg]:size-4"
                      >
                        {row.mime_type.startsWith("image/") ? (
                          <FileImage />
                        ) : /sheet|excel|csv/.test(row.mime_type) ? (
                          <FileSpreadsheet />
                        ) : /pdf|text|word/.test(row.mime_type) ? (
                          <FileText />
                        ) : (
                          <File />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium break-words">
                          <bdi>{row.file_name}</bdi>
                        </p>
                        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
                          <li>{t(kind)}</li>
                          <li>
                            <bdi>{row.mime_type}</bdi>
                          </li>
                          <li>{formatBytes(row.size_bytes)}</li>
                          <li>
                            <time dateTime={row.created_at}>
                              {formatDateTime(row.created_at, locale, ctx.organization.timezone)}
                            </time>
                          </li>
                        </ul>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {workspaceDocumentPreviewType(row.mime_type, row.size_bytes) ? (
                        <WorkspaceDocumentPreview id={row.id} name={row.file_name} />
                      ) : null}
                      <WorkspaceDocumentMetadata
                        key={ctx.organization.id + row.id}
                        workspaceId={ctx.organization.id}
                        id={row.id}
                        name={row.file_name}
                      />
                      <WorkspaceDocumentDownload id={row.id} name={row.file_name} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!result.error && (page > 1 || hasMore) ? (
            <nav
              className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3"
              aria-label={t("pagination")}
            >
              {page > 1 ? (
                <Link href={documentListHref(page - 1, term ?? "", id ?? "")} className={buttonClass("outline", "sm")}>
                  {t("previous")}
                </Link>
              ) : null}
              <span className="text-sm text-muted">{t("page", { page })}</span>
              {hasMore && page < documentMaxPage ? (
                <Link href={documentListHref(page + 1, term ?? "", id ?? "")} className={buttonClass("outline", "sm")}>
                  {t("next")}
                </Link>
              ) : null}
              {hasMore && page === documentMaxPage ? (
                <p className="text-xs text-muted">{t("pageLimit", { limit: documentMaxPage * documentPageSize })}</p>
              ) : null}
            </nav>
          ) : null}
        </CardBody>
      </Card>
    </OptimusCreateFrame>
  );
}
