import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { BuilderScheduleControls } from "./workspace-builder-schedule-controls";
import { builderScheduleCopy, builderScheduleState } from "./workspace-builder-schedule-model";
export async function WorkspaceBuilderSchedulePanel({
  organization,
  definition,
  locale,
}: {
  organization: string;
  definition: string;
  locale: string;
}) {
  const copy = builderScheduleCopy(locale);
  const result = await (
    await createClient()
  ).rpc("read_workspace_builder_schedule", { p_org: organization, p_definition: definition });
  const parsed = builderScheduleState.safeParse(result.data);
  const state = !result.error && parsed.success ? parsed.data : null;
  return (
    <Card className="mt-4">
      <CardHeader title={copy.title} description={copy.description} />
      <CardBody className="space-y-4">
        <p className="text-xs text-muted">{copy.note}</p>
        {!state ? (
          <p role="status" className="text-sm text-muted">
            {copy.unavailable}
          </p>
        ) : (
          <>
            <p role="status" className="text-sm font-medium">
              {copy[state.status]}
              {state.status === "active" ? " · " + copy[state.frequency] : ""}
            </p>
            {state.status === "active" ? (
              <>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">{copy.next}</dt>
                    <dd>
                      <time dateTime={state.nextAt}>{formatDateTime(state.nextAt, locale, state.zone)}</time>{" "}
                      <bdi>{state.zone}</bdi>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{copy.expires}</dt>
                    <dd>
                      <time dateTime={state.expiresAt}>{formatDateTime(state.expiresAt, locale, state.zone)}</time>
                    </dd>
                  </div>
                </dl>
                <div>
                  <h3 className="text-sm font-semibold">{copy.history}</h3>
                  {!state.history.length ? (
                    <p className="mt-2 text-sm text-muted">{copy.empty}</p>
                  ) : (
                    <div className="overflow-x-auto" role="region" aria-label={copy.history} tabIndex={0}>
                      <table className="w-full min-w-max text-sm">
                        <thead>
                          <tr className="border-b border-border">
                            {[copy.due, copy.ran, copy.open, copy.won, copy.lost].map((label) => (
                              <th key={label} scope="col" className="px-3 py-2 text-start">
                                {label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {state.history.map((row) => (
                            <tr key={row.dueAt}>
                              <th scope="row" className="px-3 py-2 text-start font-medium">
                                <time dateTime={row.dueAt}>{formatDateTime(row.dueAt, locale, state.zone)}</time>
                              </th>
                              <td className="px-3 py-2">
                                <time dateTime={row.ranAt}>{formatDateTime(row.ranAt, locale, state.zone)}</time>
                              </td>
                              {(["open", "won", "lost"] as const).map((key) => (
                                <td key={key} className="px-3 py-2 tabular-nums">
                                  {formatNumber(row.counts[key], locale)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : null}
            <BuilderScheduleControls definition={definition} state={state} locale={locale} />
          </>
        )}
      </CardBody>
    </Card>
  );
}
