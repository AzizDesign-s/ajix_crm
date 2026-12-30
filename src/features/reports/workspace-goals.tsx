import { getTranslations } from "next-intl/server";
import { Target } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Meter } from "@/components/ui/figures";
import { getAllPipelines } from "@/features/crm/lookups";
import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { getAccessSummary } from "@/lib/auth/session";
import { can, canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";
import { RemoveGoalButton, WorkspaceGoalForm } from "./workspace-goal-form";
import { allocationModel, goalList, unallocated } from "./workspace-goal-model";

/** Goals this person may see. With `mineOnly`, just their own, for the personal performance page. */
export async function WorkspaceGoals({
  ctx,
  locale,
  mineOnly = false,
}: {
  ctx: WorkspaceContext;
  locale: string;
  mineOnly?: boolean;
}) {
  const t = await getTranslations("workspaceGoals");
  const org = ctx.organization.id;
  const { data, error } = await (await createClient()).rpc("workspace_goals", { p_org: org });
  const parsed = goalList.safeParse(error ? null : data);
  if (!parsed.success)
    return mineOnly ? null : (
      <p role="status" className="text-sm text-muted">
        {t("unavailable")}
      </p>
    );
  const rows = mineOnly ? parsed.data.rows.filter((row) => row.mine) : parsed.data.rows;
  if (mineOnly && !rows.length) return null;
  const { can_set, options } = parsed.data;
  const archived = new Set(
    options
      ? (await getAllPipelines(org)).filter((pipeline) => pipeline.archived_at).map((pipeline) => pipeline.id)
      : [],
  );
  // The person may set goals but signed in with a password only: say what is missing instead of hiding the form.
  const needsTwoStep =
    !can_set &&
    !mineOnly &&
    canWrite(ctx, "settings.manage") &&
    canWrite(ctx, "team.manage") &&
    can(ctx, "reports.read") &&
    (await getAccessSummary())?.aal !== "aal2";
  const show = (value: string, currency: string | null) =>
    currency ? formatCurrency(value, currency, locale) : formatNumber(Number(value), locale);
  return (
    <>
      <Card>
        <CardHeader title={t(mineOnly ? "mine" : "title")} description={t("counting")} />
        <CardBody>
          {rows.length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {rows.map((row) => {
                const who = row.name ?? ctx.organization.name;
                const percent = row.percentage === null ? null : Number(row.percentage);
                return (
                  <li key={row.id} className="min-w-0 space-y-2 rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {t(`metric.${row.metric}`)} · <bdi>{who}</bdi>
                        </p>
                        <p className="text-xs text-muted">
                          {t(`scope.${row.scope}`)} · {t(`period.${row.period}`)} · {t(`state.${row.state}`)} ·{" "}
                          <bdi>
                            {formatDate(row.starts_on, locale)} – {formatDate(row.ends_on, locale)}
                          </bdi>
                        </p>
                      </div>
                      {can_set && !mineOnly ? (
                        <RemoveGoalButton org={org} id={row.id} name={`${t(`metric.${row.metric}`)} · ${who}`} />
                      ) : null}
                    </div>
                    <p className="tabular text-sm">
                      {row.achieved === null
                        ? t("targetOnly", { target: show(row.target, row.currency) })
                        : t("progress", {
                            achieved: show(row.achieved, row.currency),
                            target: show(row.target, row.currency),
                            percent: formatNumber(percent ?? 0, locale),
                          })}
                    </p>
                    {percent !== null ? (
                      <Meter label={`${t(`metric.${row.metric}`)} · ${who}`} percent={percent} />
                    ) : (
                      <p className="text-xs text-muted">{t("restricted")}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title={t("empty")} icon={<Target />} />
          )}
        </CardBody>
      </Card>
      {needsTwoStep ? (
        <Card>
          <CardHeader title={t("add")} description={t("twoStepNeeded")} />
          <CardBody>
            <TwoFactorLink next="/app/reports/goals" />
          </CardBody>
        </Card>
      ) : null}
      {can_set && options && !mineOnly ? (
        <Card>
          <CardHeader title={t("add")} description={t("addHint")} />
          <CardBody>
            <WorkspaceGoalForm
              org={org}
              options={{ ...options, pipeline: options.pipeline.filter((pipeline) => !archived.has(pipeline.id)) }}
            />
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}

/** This month's revenue targets by level, with the amount not yet given to the level below. */
export async function WorkspaceTargetAllocation({ org, locale }: { org: string; locale: string }) {
  const t = await getTranslations("workspaceGoals");
  const { data, error } = await (await createClient()).rpc("workspace_target_allocation", { p_org: org });
  if (error?.code === "42501") return null;
  const parsed = allocationModel.safeParse(error ? null : data);
  if (!parsed.success)
    return (
      <p role="status" className="text-sm text-muted">
        {t("allocationUnavailable")}
      </p>
    );
  const d = parsed.data;
  const money = (value: string | number) => formatCurrency(value, d.currency, locale);
  const left = (target: string | null, allocated: string) => {
    const rest = unallocated(target, allocated);
    if (rest === null) return t("notSet");
    return rest < 0 ? t("over", { amount: money(-rest) }) : money(rest);
  };
  const levels = [
    { key: "organization", value: d.organization, rest: null },
    { key: "departments", value: d.departments, rest: left(d.organization, d.departments) },
    { key: "teams", value: d.teams, rest: left(d.organization, d.teams) },
    { key: "employees", value: d.employees, rest: left(d.organization, d.employees) },
  ] as const;
  return (
    <Card>
      <CardHeader title={t("allocation")} description={t("allocationHint", { month: d.month.slice(0, 7) })} />
      <CardBody className="space-y-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted">
              {(["level", "allocated", "remaining"] as const).map((key) => (
                <th
                  key={key}
                  scope="col"
                  className={"py-2 font-medium " + (key === "level" ? "text-start" : "text-end")}
                >
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {levels.map((level) => (
              <tr key={level.key}>
                <th scope="row" className="py-2 text-start font-normal">
                  {t(`levels.${level.key}`)}
                </th>
                <td className="tabular py-2 text-end">
                  {level.value === null ? t("notSet") : money(level.value)}
                  {level.value !== null && Number(d.organization ?? 0) > 0 ? (
                    <Meter
                      className="ms-auto mt-1 h-1 max-w-40"
                      label={t(`levels.${level.key}`)}
                      percent={(Number(level.value) / Number(d.organization)) * 100}
                    />
                  ) : null}
                </td>
                <td className="tabular py-2 text-end">{level.rest ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.rows.length ? (
          <table className="w-full text-sm">
            <caption className="py-2 text-start font-medium">{t("byTeam")}</caption>
            <thead>
              <tr className="text-muted">
                {(["team", "teamTarget", "employeeTotal", "remaining"] as const).map((key) => (
                  <th
                    key={key}
                    scope="col"
                    className={"py-2 font-medium " + (key === "team" ? "text-start" : "text-end")}
                  >
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="py-2 text-start font-normal">
                    <bdi>{row.name}</bdi>
                  </th>
                  <td className="tabular py-2 text-end">{row.target === null ? t("notSet") : money(row.target)}</td>
                  <td className="tabular py-2 text-end">{money(row.employees)}</td>
                  <td className="tabular py-2 text-end">{left(row.target, row.employees)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </CardBody>
    </Card>
  );
}
