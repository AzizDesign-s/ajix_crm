import { getTranslations } from "next-intl/server";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { Card } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { memberNameMap } from "@/features/crm/lookups";
import { auditCopy } from "@/features/platform/audit-view-copy";
import { auditActorTypes } from "@/features/platform/audit-view-model";
import { Link } from "@/i18n/navigation";
import { type SearchParams, buildQueryString } from "@/lib/list-params";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { auditAreas, auditChanges, auditEvents } from "./workspace-audit-changes";
import { AUDIT_EXPORT_LIMIT, workspaceAuditQuery } from "./workspace-audit-model";
import { auditNames, loadWorkspaceAudit } from "./workspace-audit-query";

const path = "/app/settings/audit";

export async function WorkspaceAuditViewer({
  ctx,
  locale,
  params,
}: {
  ctx: WorkspaceContext;
  locale: string;
  params: SearchParams;
}) {
  if (!can(ctx, "audit.read")) return null;
  const t = await getTranslations("common");
  const ta = await getTranslations("admin");
  const tx = await getTranslations("workspaceAudit");
  const c = auditCopy(locale);
  const query = workspaceAuditQuery(params);
  const names = await memberNameMap(ctx.organization.id);
  const employeeText = await getTranslations("workspaceEmployeeRecordSummary");
  const reset = (
    <Link href={path} className={buttonClass("outline", "sm")}>
      {c.clear}
    </Link>
  );
  const toolbar = (count?: number) => (
    <AdminListToolbar
      searchable={false}
      resultCount={count}
      filters={[
        {
          key: "actor_type",
          label: c.actor,
          emptyLabel: c.allActors,
          options: auditActorTypes.map((value) => ({ value, label: c[value] })),
        },
        {
          key: "actor_id",
          label: employeeText("auditEmployee"),
          emptyLabel: employeeText("auditAllEmployees"),
          options: Array.from(names, ([value, label]) => ({ value, label })).sort((a, b) =>
            a.label.localeCompare(b.label, locale),
          ),
        },
        {
          key: "area",
          label: tx("area"),
          emptyLabel: tx("allAreas"),
          options: (Object.keys(auditAreas) as (keyof typeof auditAreas)[]).map((value) => ({
            value,
            label: tx(`areas.${value}`),
          })),
        },
        {
          key: "event",
          label: tx("event"),
          emptyLabel: tx("allEvents"),
          options: (Object.keys(auditEvents) as (keyof typeof auditEvents)[]).map((value) => ({
            value,
            label: tx(`events.${value}`),
          })),
        },
        { key: "from", label: c.from, type: "date" },
        { key: "to", label: c.to, type: "date" },
      ]}
    />
  );
  const hint =
    locale === "ar"
      ? "تستخدم فلاتر التاريخ التوقيت العالمي المنسق. تُعرض أوقات الأحداث وفق المنطقة الزمنية لمساحة العمل."
      : "Date filters use UTC. Event times are displayed in the workspace timezone.";
  if (query.invalid || query.capped || (query.actorId && !names.has(query.actorId)))
    return (
      <Card>
        {toolbar()}
        <ErrorState
          title={locale === "ar" ? "فلاتر سجل التدقيق أو الصفحة غير صالحة." : "Invalid audit filters or page."}
          body={c.invalidDate}
          action={reset}
        />
      </Card>
    );

  const { data: logs, error, count } = await loadWorkspaceAudit(ctx, query, query.list);
  const firstPage = path + buildQueryString(params, { page: null });
  if (error || !logs || count === null)
    return (
      <Card>
        {toolbar()}
        <ErrorState
          title={c.error}
          action={
            <Link href={path + buildQueryString(params, {})} className={buttonClass("outline", "sm")}>
              {c.retry}
            </Link>
          }
        />
      </Card>
    );
  if (!logs.length)
    return (
      <Card>
        {toolbar(count)}
        <EmptyState
          title={query.filtered || count > 0 ? c.noResults : c.empty}
          action={
            query.list.page > 1 ? (
              <Link href={firstPage} className={buttonClass("outline", "sm")}>
                {c.firstPage}
              </Link>
            ) : query.filtered ? (
              reset
            ) : undefined
          }
        />
      </Card>
    );

  const references = await auditNames(ctx, logs);
  return (
    <Card>
      {toolbar(count)}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3">
        <p className="text-xs text-muted">
          {hint} {tx("privacy")}
        </p>
        {!can(ctx, "reports.export") ? null : count > AUDIT_EXPORT_LIMIT ? (
          <p className="text-xs text-muted">{tx("exportLimit", { limit: AUDIT_EXPORT_LIMIT })}</p>
        ) : (
          <a
            href={"/api/reports/audit-log" + buildQueryString(params, { page: null, size: null })}
            download
            className={buttonClass("outline", "sm")}
          >
            {tx("export")}
          </a>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-muted/60 text-xs text-muted">
            <tr>
              {[t("date"), ta("actor"), ta("action"), ta("changes")].map((label) => (
                <th key={label} scope="col" className="px-4 py-2 text-start font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2 whitespace-nowrap text-muted">
                  {formatDateTime(l.created_at, locale, ctx.organization.timezone)}
                </td>
                <td className="px-4 py-2">{l.actor_id ? (names.get(l.actor_id) ?? l.actor_type) : t("system")}</td>
                <td className="px-4 py-2 font-mono text-xs">{l.action}</td>
                <td className="max-w-md px-4 py-2 text-xs text-muted">
                  {l.summary ? <p className="break-words">{l.summary}</p> : null}
                  <AuditChangeList changes={auditChanges(ctx, l, references)} text={tx} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AdminListPagination page={query.list.page} pageSize={query.list.pageSize} total={count} />
    </Card>
  );
}

function AuditChangeList({
  changes,
  text,
}: {
  changes: ReturnType<typeof auditChanges>;
  text: Awaited<ReturnType<typeof getTranslations<"workspaceAudit">>>;
}) {
  if (!changes.length) return null;
  return (
    <details>
      <summary className="cursor-pointer">{text("fields", { count: changes.length })}</summary>
      <dl className="mt-1 space-y-1">
        {changes.map((change) => (
          <div key={change.field} className="flex flex-wrap gap-x-2">
            <dt className="font-mono">{change.field}</dt>
            <dd>
              {change.hidden ? (
                text("notShown")
              ) : (
                <>
                  <span>{text("before")}</span> <bdi>{change.from ?? text("emptyValue")}</bdi>{" "}
                  <span>{text("after")}</span> <bdi>{change.to ?? text("emptyValue")}</bdi>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
