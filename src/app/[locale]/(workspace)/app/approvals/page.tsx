import { ChevronRight, FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { z } from "zod";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { LinkTabs } from "@/components/ui/page-header";
import { ApprovalTimingForm } from "@/features/approvals/approval-timing-form";
import { approvalDue, approvalTiming } from "@/features/approvals/approval-timing-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";

const decisions = ["pending", "approved", "changes_requested", "rejected", "withdrawn"] as const;
const result = z.object({
  more: z.boolean(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      quotation_id: z.uuid(),
      version_id: z.uuid(),
      quote_number: z.string(),
      title: z.string().nullable(),
      can_open: z.boolean(),
      at: z.string().nullable(),
      decision: z.enum(decisions),
    }),
  ),
});

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("approvalInbox") };
}

export default async function Approvals({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ view?: string; page?: string; status?: string }>;
}) {
  const ctx = await requirePermission("quotations.read");
  const { locale } = await params;
  const copy = await getTranslations("approvalInboxPage");
  const nav = await getTranslations("nav");
  const quote = await getTranslations("quotations");
  const mayReview = canWrite(ctx, "quotations.approve");
  const choices = mayReview ? (["pending", "submitted", "decisions"] as const) : (["submitted", "decisions"] as const);
  const timingCopy = await getTranslations("approvalTiming");
  const paging = await getTranslations("approvalInboxPaging");
  const { view: requested, page: rawPage, status: rawStatus } = await searchParams;
  const page = typeof rawPage === "string" && /^[1-9]\d{0,3}$/.test(rawPage) ? Math.min(Number(rawPage), 1000) : 1;
  const view = choices.find((key) => key === requested) ?? choices[0];
  // Every request under "pending" already has one status, so a filter there would only repeat the tab.
  const statuses =
    view === "submitted"
      ? decisions
      : view === "decisions"
        ? (["approved", "changes_requested", "rejected"] as const)
        : [];
  const status = statuses.find((key) => key === rawStatus);
  const db = await createClient();
  const timing = approvalTiming.safeParse(
    (await db.rpc("workspace_approval_timing", { p_org: ctx.organization.id })).data,
  );
  const now = new Date();
  const { data, error } = status
    ? await db.rpc("workspace_approval_inbox_filtered", {
        p_org: ctx.organization.id,
        p_view: view,
        p_status: status,
        p_page: page,
      })
    : await db.rpc("workspace_approval_inbox_page", { p_org: ctx.organization.id, p_view: view, p_page: page });
  const base = "/app/approvals?view=" + view + (status ? "&status=" + status : "");
  const statusLabel = (key: (typeof decisions)[number]) =>
    key === "pending" ? copy("pendingReview") : key === "withdrawn" ? copy("withdrawn") : quote(`internal.${key}`);
  const parsed = result.safeParse(data);
  return (
    <OptimusCreateFrame title={nav("approvalInbox")} description={copy("description")}>
      <LinkTabs
        active={view}
        tabs={choices.map((key) => ({ key, label: copy(key), href: "/app/approvals?view=" + key }))}
      />
      {statuses.length ? (
        <nav aria-label={copy("statusFilter")} className="flex flex-wrap gap-2">
          {[undefined, ...statuses].map((key) => (
            <Link
              key={key ?? "all"}
              href={"/app/approvals?view=" + view + (key ? "&status=" + key : "")}
              aria-current={status === key ? "page" : undefined}
              className={buttonClass(status === key ? "primary" : "outline", "sm")}
            >
              {key ? statusLabel(key) : copy("allStatuses")}
            </Link>
          ))}
        </nav>
      ) : null}
      <Card>
        <CardHeader title={copy(view)} />
        <CardBody>
          {error || !parsed.success ? (
            <ErrorState title={copy("failure")} />
          ) : (
            <>
              {parsed.data.rows.length ? (
                <ul className="divide-y divide-border">
                  {parsed.data.rows.map((row) => {
                    const due =
                      timing.success && row.decision === "pending"
                        ? approvalDue(row.at, timing.data.deadline_hours, now)
                        : null;
                    const title = (
                      <>
                        <bdi>{row.quote_number}</bdi>
                        {row.title ? " · " + row.title : ""}
                      </>
                    );
                    return (
                      <li
                        key={row.id}
                        className={cn(
                          "relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-3",
                          row.can_open && "hover:bg-surface-muted/60",
                        )}
                      >
                        <span
                          className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-muted text-muted max-sm:hidden"
                          aria-hidden
                        >
                          <FileText className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          {row.can_open ? (
                            <Link
                              className="block text-sm font-medium break-words after:absolute after:inset-0 after:rounded-lg hover:underline"
                              href={`/app/quotations/${row.quotation_id}?version=${row.version_id}`}
                            >
                              {title}
                            </Link>
                          ) : (
                            <>
                              <p className="font-medium break-words">{title}</p>
                              <p className="text-xs text-muted">{copy("detailRestricted")}</p>
                            </>
                          )}
                          <p className="text-xs text-muted">
                            {row.at ? formatDateTime(row.at, locale, ctx.organization.timezone) : ""}
                          </p>
                          {due ? (
                            <p className={due.late ? "text-xs font-medium text-danger" : "text-xs text-muted"}>
                              {timingCopy(due.late ? "overdue" : "due", {
                                date: formatDateTime(due.at, locale, ctx.organization.timezone),
                              })}
                            </p>
                          ) : null}
                        </div>
                        <StatusBadge
                          status={row.decision === "pending" ? "pending_approval" : row.decision}
                          label={statusLabel(row.decision)}
                        />
                        {row.can_open ? (
                          <ChevronRight className="size-4 shrink-0 text-subtle rtl:rotate-180" aria-hidden />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState title={copy("empty")} />
              )}
              {page > 1 || parsed.data.more ? (
                <nav aria-label={paging("paging")} className="mt-3 flex flex-wrap items-center gap-2">
                  {page > 1 ? (
                    <Link className={buttonClass("outline", "sm")} href={`${base}&page=${page - 1}`}>
                      {paging("newer")}
                    </Link>
                  ) : null}
                  <span className="text-xs text-muted">{paging("page", { number: page })}</span>
                  {parsed.data.more && page < 1000 ? (
                    <Link className={buttonClass("outline", "sm")} href={`${base}&page=${page + 1}`}>
                      {paging("older")}
                    </Link>
                  ) : null}
                  {parsed.data.more && page === 1000 ? (
                    <span className="text-xs text-muted">{paging("end")}</span>
                  ) : null}
                </nav>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
      {timing.success && canWrite(ctx, "settings.manage") ? (
        <ApprovalTimingForm org={ctx.organization.id} initial={timing.data} />
      ) : null}
    </OptimusCreateFrame>
  );
}
