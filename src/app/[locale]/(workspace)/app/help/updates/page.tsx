import { Megaphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { LinkTabs } from "@/components/ui/page-header";
import {
  productUpdateKind,
  productUpdatesSchema,
  productUpdatesCopy,
} from "@/features/support/workspace-product-updates-model";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { first, type SearchParams } from "@/lib/list-params";
import { formatDateTime } from "@/lib/utils";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";

const pageSize = 10;
const path = "/app/help/updates";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: productUpdatesCopy((await params).locale).title };
}
export default async function ProductUpdates({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  const query = await searchParams;
  const n = Number(first(query.page));
  const page = Number.isSafeInteger(n) && n >= 1 && n <= 10000 ? n : 1;
  const kind = productUpdateKind.safeParse(first(query.kind)).data;
  const copy = productUpdatesCopy(locale);
  const db = await createClient();
  const result = await db.rpc("workspace_product_updates", {
    p_org: ctx.organization.id,
    p_page: page,
    p_limit: pageSize,
    ...(kind ? { p_kind: kind } : {}),
  });
  const rows = productUpdatesSchema.safeParse(result.data);
  const toPage = (p: number) => path + "?page=" + p + (kind ? "&kind=" + kind : "");
  const date = (v: string) => formatDateTime(v, locale, ctx.organization.timezone);
  return (
    <>
      <WorkspaceAdminHeader
        title={copy.title}
        icon={<Megaphone />}
        description={copy.description}
        actions={
          <Link href="/app/help" className={buttonClass("outline", "sm")}>
            {copy.back}
          </Link>
        }
      />
      <LinkTabs
        active={kind ?? "all"}
        className="mb-4 flex-wrap"
        tabs={[
          { key: "all", label: copy.all, href: path },
          ...productUpdateKind.options.map((key) => ({ key, label: copy.kinds[key], href: path + "?kind=" + key })),
        ]}
      />
      <p className="mb-4 text-sm text-muted">{copy.authored}</p>
      {result.error || !rows.success ? (
        <ErrorState title={copy.failed} />
      ) : (
        <>
          {!rows.data.length ? (
            <EmptyState title={copy.empty} />
          ) : (
            <div className="grid min-w-0 gap-3">
              {rows.data.slice(0, pageSize).map((row) => (
                <Card key={row.id} className="min-w-0">
                  <CardHeader
                    className="flex-wrap"
                    title={<bdi className="break-words">{row.title}</bdi>}
                    actions={
                      <div className="flex flex-wrap gap-2">
                        <Badge>{copy.kinds[row.kind]}</Badge>
                        <Badge>{copy[row.audience]}</Badge>
                      </div>
                    }
                  />
                  <CardBody className="space-y-2">
                    <p dir="auto" className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                      {row.body}
                    </p>
                    <p className="text-xs text-muted">
                      {copy.starts}: <time dateTime={row.starts_at}>{date(row.starts_at)}</time>
                      {row.ends_at ? (
                        <>
                          {" "}
                          · {copy.ends}: <time dateTime={row.ends_at}>{date(row.ends_at)}</time>
                        </>
                      ) : null}
                    </p>
                    {row.truncated ? <p className="text-xs text-muted">{copy.truncated}</p> : null}
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
          {page > 1 || rows.data.length > pageSize ? (
            <nav aria-label={copy.pages} className="mt-4 flex flex-wrap gap-2">
              {page > 1 ? (
                <Link href={toPage(page - 1)} className={buttonClass("outline", "sm")}>
                  {copy.previous}
                </Link>
              ) : null}
              {page < 10000 && rows.data.length > pageSize ? (
                <Link href={toPage(page + 1)} className={buttonClass("outline", "sm")}>
                  {copy.next}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </>
  );
}
