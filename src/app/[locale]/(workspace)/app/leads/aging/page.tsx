import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { visibleWorkspaceFields } from "@/lib/workspace-list-visibility";
const parsedRows = z.object({
  more: z.boolean(),
  rows: z.array(z.object({ id: z.uuid(), name: z.string(), age_days: z.number().int().nonnegative() })).max(50),
});
const ageTone = (days: number) =>
  days >= 90
    ? ({ tone: "red", bar: "bg-danger" } as const)
    : days >= 30
      ? ({ tone: "amber", bar: "bg-warning" } as const)
      : ({ tone: "blue", bar: "bg-info" } as const);
export default async function LeadAge({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; owner?: string; page?: string }>;
}) {
  const ctx = await requirePermission("leads.read");
  const t = await getTranslations("workspaceLeadAge");
  const params = await searchParams;
  const days = [7, 14, 30].find((day) => String(day) === params.days) ?? 7;
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page) ? Math.min(1000, Number(params.page)) : 1;
  const mayFilterOwner = visibleWorkspaceFields(ctx, "lead", ["owner_id"]).length === 1;
  const only = params.owner === "unassigned";
  const response =
    only && !mayFilterOwner
      ? null
      : await (
          await createClient()
        ).rpc("workspace_lead_age", {
          p_org: ctx.organization.id,
          p_min_days: days,
          p_only_unassigned: only,
          p_page: page,
        });
  const rows = parsedRows.safeParse(response?.data);
  // The bars compare the leads on this page with the oldest of them.
  const longest = Math.max(1, ...(rows.success ? rows.data.rows.map((row) => row.age_days) : []));
  const url = (day: number, unassigned: boolean, nextPage = 1) =>
    "/app/leads/aging?" +
    new URLSearchParams({
      days: String(day),
      ...(unassigned ? { owner: "unassigned" } : {}),
      ...(nextPage === 1 ? {} : { page: String(nextPage) }),
    });
  return (
    <OptimusCreateFrame
      title={t("title")}
      description={t("description")}
      actions={
        <Link href="/app/leads" className={buttonClass("outline", "sm")}>
          {t("back")}
        </Link>
      }
    >
      <div className="flex flex-wrap gap-2" aria-label={t("filters")}>
        {[7, 14, 30].map((n) => (
          <Link
            key={n}
            aria-current={n === days ? "page" : undefined}
            href={url(n, only && mayFilterOwner)}
            className={buttonClass(n === days ? "primary" : "outline", "sm")}
          >
            {t("threshold", { days: n })}
          </Link>
        ))}
        {mayFilterOwner ? (
          <Link
            href={url(days, !only)}
            aria-current={only ? "page" : undefined}
            className={buttonClass(only ? "primary" : "outline", "sm")}
          >
            {t("unassigned")}
          </Link>
        ) : null}
      </div>
      <Card>
        <CardBody>
          {!response || response.error || !rows.success ? (
            <ErrorState title={t("unavailable")} />
          ) : (
            <>
              {!rows.data.rows.length ? (
                <EmptyState title={t("empty")} />
              ) : (
                <ul className="divide-y divide-border">
                  {rows.data.rows.map((row) => (
                    <li
                      key={row.id}
                      className="relative -mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-lg px-2 py-2.5 hover:bg-surface-muted/60 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_8rem]"
                    >
                      <Link
                        className="text-sm font-medium break-words after:absolute after:inset-0 after:rounded-lg hover:underline"
                        href={`/app/leads/${row.id}`}
                      >
                        {row.name}
                      </Link>
                      <span
                        className="h-1.5 rounded-full bg-surface-muted max-sm:order-last max-sm:col-span-2"
                        aria-hidden
                      >
                        <span
                          className={cn("block h-full rounded-full", ageTone(row.age_days).bar)}
                          style={{ width: `${Math.max(2, (row.age_days / longest) * 100)}%` }}
                        />
                      </span>
                      <span className="justify-self-end">
                        <Badge tone={ageTone(row.age_days).tone}>{t("age", { days: row.age_days })}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {page > 1 || rows.data.more ? (
                <nav className="mt-4 flex items-center gap-2" aria-label={t("pages")}>
                  {page > 1 ? (
                    <Link href={url(days, only, page - 1)} className={buttonClass("outline", "sm")}>
                      {t("previous")}
                    </Link>
                  ) : null}
                  <span className="text-sm">{t("page", { page })}</span>
                  {rows.data.more && page < 1000 ? (
                    <Link href={url(days, only, page + 1)} className={buttonClass("outline", "sm")}>
                      {t("next")}
                    </Link>
                  ) : null}
                  {rows.data.more && page === 1000 ? <span className="text-xs text-muted">{t("limited")}</span> : null}
                </nav>
              ) : null}
            </>
          )}
        </CardBody>
      </Card>
    </OptimusCreateFrame>
  );
}
