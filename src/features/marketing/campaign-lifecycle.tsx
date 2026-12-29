import { getTranslations } from "next-intl/server";
import { ErrorState } from "@/components/ui/feedback";
import { memberNameMap, memberOptions } from "@/features/crm/lookups";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { CampaignLifecycleControls } from "./campaign-lifecycle-controls";
import { campaignDetails, campaignEvent } from "./campaign-lifecycle-model";

export async function CampaignLifecycle({ ctx, locale, id }: { ctx: WorkspaceContext; locale: string; id: string }) {
  if (!canWrite(ctx, "marketing.manage")) return null;
  const [t, names, owners, result] = await Promise.all([
    getTranslations("campaignLifecycle"),
    memberNameMap(ctx.organization.id),
    memberOptions(ctx.organization.id),
    (await createClient()).rpc("workspace_campaign_details", { p_org: ctx.organization.id, p_campaign: id }),
  ]);
  const details = campaignDetails.safeParse(result.error ? null : result.data);
  if (!details.success) return <ErrorState title={t("unavailable")} />;
  const { owner_id, archived, in_use, history } = details.data;
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">{t(archived ? "archivedNote" : "description")}</p>
      <CampaignLifecycleControls
        key={id + ":" + owner_id + ":" + archived}
        id={id}
        owner={owner_id}
        owners={owners}
        archived={archived}
        inUse={in_use}
      />
      <section aria-label={t("history")} className="border-t border-border pt-4">
        <h3 className="mb-2 text-sm font-semibold">{t("history")}</h3>
        {history.length ? (
          <ul className="relative space-y-3 border-s border-border ps-4 text-sm">
            {history.map((entry, index) => (
              <li key={entry.at + index}>
                <p>{t(`events.${campaignEvent(entry.action, entry.fields)}`)}</p>
                <p className="text-xs text-muted">
                  <bdi>{(entry.actor_id && names.get(entry.actor_id)) ?? t("system")}</bdi> ·{" "}
                  <time dateTime={entry.at}>{formatDateTime(entry.at, locale, ctx.organization.timezone)}</time>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("noHistory")}</p>
        )}
      </section>
    </div>
  );
}
