import { LifeBuoy } from "lucide-react";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { PageHeader, DescriptionList } from "@/components/ui/page-header";
import {
  grantHistory,
  grantHistoryStatus,
  supportGrantHistoryCopy,
} from "@/features/support/workspace-grant-history-model";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { notFound } from "next/navigation";

const path = "/app/security/support-history";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "سجل وصول الدعم" : "Support access history" };
}

export default async function SupportGrantHistory({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await getWorkspace();
  const canManage = can(ctx, "settings.manage");
  if (!canManage && !can(ctx, "audit.read")) notFound();
  const { locale } = await params;
  const query = await searchParams;
  const status = grantHistoryStatus.safeParse(first(query.status)).data;
  const pageInput = Number(first(query.page));
  const page = Number.isSafeInteger(pageInput) && pageInput >= 1 && pageInput <= 10000 ? pageInput : 1;
  const c = supportGrantHistoryCopy(locale);
  const db = await createClient();
  const result = await db.rpc("workspace_support_access_history", {
    p_org: ctx.organization.id,
    p_page: page,
    ...(status ? { p_status: status } : {}),
  });
  if (result.error?.code === "42501") notFound();
  const rows = grantHistory.safeParse(result.data);
  const time = (v: string) => formatDateTime(v, locale, ctx.organization.timezone);
  const toPage = (p: number) => path + "?page=" + p + (status ? "&status=" + status : "");
  return (
    <>
      <PageHeader
        title={c.title}
        description={c.description}
        actions={
          canManage ? (
            <Link className={buttonClass("outline", "sm")} href="/app/settings/support-access">
              {c.manage}
            </Link>
          ) : null
        }
      />
      <SegmentedGroup label={c.all} className="mb-4">
        {[undefined, ...grantHistoryStatus.options].map((key) => (
          <SegmentLink key={key ?? "all"} active={status === key} href={path + (key ? "?status=" + key : "")}>
            {key ? c.status[key] : c.all}
          </SegmentLink>
        ))}
      </SegmentedGroup>
      <Card>
        <CardHeader title={c.heading} description={c.expiresHint} />
        {!rows.success || result.error ? (
          <ErrorState title={c.error} />
        ) : (
          <CardBody>
            {rows.data.length === 0 ? (
              <EmptyState title={c.empty} />
            ) : (
              <ul className="space-y-4">
                {rows.data.slice(0, 30).map((row) => (
                  <li className="space-y-4 rounded-xl border border-border p-5" key={row.id}>
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        aria-hidden
                        className="grid size-9 place-items-center rounded-lg bg-surface-muted text-muted [&_svg]:size-4"
                      >
                        <LifeBuoy />
                      </span>
                      <StatusBadge
                        status={row.status}
                        label={c.status[row.status]}
                        tone={row.status === "expired" ? "slate" : undefined}
                      />
                      <span className="text-13 text-muted">{time(row.requested_at)}</span>
                    </div>
                    <DescriptionList
                      columns={3}
                      items={[
                        { label: c.requested, value: time(row.requested_at) },
                        ...(row.decided_at ? [{ label: c.decided, value: time(row.decided_at) }] : []),
                        ...(row.starts_at ? [{ label: c.starts, value: time(row.starts_at) }] : []),
                        ...(row.expires_at
                          ? [{ label: row.status === "expired" ? c.expired : c.ends, value: time(row.expires_at) }]
                          : []),
                        ...(row.revoked_at ? [{ label: c.revoked, value: time(row.revoked_at) }] : []),
                        { label: c.hours, value: formatNumber(row.duration_hours, locale) },
                        {
                          label: c.scope,
                          value: row.modules.length
                            ? row.modules
                                .map((m) => (locale === "ar" ? (m.name_ar ?? m.name) : m.name))
                                .join(locale === "ar" ? "، " : ", ")
                            : "—",
                        },
                      ]}
                    />
                    {row.incomplete_scope ? <p className="text-xs text-muted">{c.unknown}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {page > 1 || rows.data.length > 30 ? (
              <nav className="mt-3 flex flex-wrap gap-2" aria-label={c.pages}>
                {page > 1 ? (
                  <Link className={buttonClass("outline", "sm")} href={toPage(page - 1)}>
                    {c.previous}
                  </Link>
                ) : null}
                {page < 10000 && rows.data.length > 30 ? (
                  <Link className={buttonClass("outline", "sm")} href={toPage(page + 1)}>
                    {c.next}
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </CardBody>
        )}
      </Card>
    </>
  );
}
