import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { AdminListPagination, AdminListToolbar } from "@/components/platform/admin-list-controls";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { memberNameMap } from "@/features/crm/lookups";
import { first, parseListParams, type SearchParams } from "@/lib/list-params";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { canSeeEmployeeSignIns, employeeSignIns } from "./employee-sign-ins-model";

export async function EmployeeSignIns({
  ctx,
  locale,
  params,
}: {
  ctx: WorkspaceContext;
  locale: string;
  params: SearchParams;
}) {
  if (!canSeeEmployeeSignIns(ctx)) return null;
  const [t, sessions, employee, names, db] = await Promise.all([
    getTranslations("employeeSignIns"),
    getTranslations("accountSessions"),
    getTranslations("workspaceEmployeeRecordSummary"),
    memberNameMap(ctx.organization.id),
    createClient(),
  ]);
  const paging = parseListParams(params, { sortable: ["created_at"], defaultSort: "created_at" });
  const member = z.uuid().safeParse(first(params.actor_id));
  const { data, error } = await db.rpc("workspace_employee_sign_ins", {
    p_org: ctx.organization.id,
    p_member: member.success ? member.data : null,
    p_offset: (paging.page - 1) * paging.pageSize,
    p_limit: paging.pageSize,
  });
  const parsed = employeeSignIns.safeParse(error ? null : data);
  if (!parsed.success) return <ErrorState title={t("unavailable")} />;
  const { rows, total, shared } = parsed.data;
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <AdminListToolbar
        searchable={false}
        resultCount={total}
        filters={[
          {
            key: "actor_id",
            label: employee("auditEmployee"),
            emptyLabel: employee("auditAllEmployees"),
            options: Array.from(names, ([value, label]) => ({ value, label })).sort((a, b) =>
              a.label.localeCompare(b.label, locale),
            ),
          },
        ]}
      />
      <CardBody className="space-y-3">
        {shared ? <p className="text-sm text-muted">{t("shared", { count: shared })}</p> : null}
        {rows.length ? (
          <ul className="divide-y divide-border">
            {rows.map((row, index) => (
              <li
                key={row.user_id + row.at + index}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <bdi className="font-medium">{names.get(row.user_id) ?? t("unknown")}</bdi>
                  <bdi className="text-muted">{row.device ?? sessions("unknownDevice")}</bdi>
                  {row.new_device ? <Badge>{sessions("newDevice")}</Badge> : null}
                </span>
                <time dateTime={row.at} className="text-xs text-muted">
                  {formatDateTime(row.at, locale, ctx.organization.timezone)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("empty")}</p>
        )}
      </CardBody>
      {total > 0 ? <AdminListPagination total={total} page={paging.page} pageSize={paging.pageSize} /> : null}
    </Card>
  );
}
