import { getLocale, getTranslations } from "next-intl/server";
import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getAccessSummary } from "@/lib/auth/session";
import { canWrite, scopeOf, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { OpenAccessReview, StartAccessReview } from "./access-review-controls";
import { accessReviewState } from "./access-review-model";

/** Periodic sign-off of who has access, for administrators signed in with two-factor. */
export async function AccessReview({ ctx }: { ctx: WorkspaceContext }) {
  if (!ctx.role.is_superuser || !canWrite(ctx, "team.manage") || scopeOf(ctx, "team.manage") !== "all") return null;
  const locale = await getLocale();
  const t = await getTranslations("accessReview");
  const result = await (await createClient()).rpc("workspace_access_review", { p_org: ctx.organization.id });
  const state = accessReviewState.safeParse(result.error ? null : result.data);
  const zone = ctx.organization.timezone;
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {!state.success ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm text-muted">
              {t("needsTwoFactor")}
            </p>
            {(await getAccessSummary())?.aal === "aal2" ? null : <TwoFactorLink next="/app/security" />}
          </div>
        ) : (
          <>
            {state.data.open ? (
              <>
                <p className="text-xs text-muted">
                  {t("started", { date: formatDateTime(state.data.open.started_at, locale, zone) })}
                </p>
                <OpenAccessReview org={ctx.organization.id} review={state.data.open} />
              </>
            ) : (
              <StartAccessReview org={ctx.organization.id} />
            )}
            {state.data.history.length ? (
              <ul className="space-y-2 border-t border-border pt-3 text-sm" aria-label={t("history")}>
                {state.data.history.map((entry) => (
                  <li key={entry.completed_at}>
                    <p>
                      {t("completed", {
                        date: formatDateTime(entry.completed_at, locale, zone),
                        name: entry.by ?? "–",
                      })}
                    </p>
                    <p className="text-xs text-muted">
                      {t("summary", {
                        kept: entry.kept,
                        changed: entry.changed,
                        next: formatDate(entry.next_review_on, locale),
                      })}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
