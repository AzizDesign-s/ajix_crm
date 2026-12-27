import "server-only";
import { getTranslations } from "next-intl/server";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { marketingReport, type MarketingDimension } from "./marketing-report-model";
import { attributionCopy } from "./workspace-utm-attribution-model";

export async function readMarketingReport(
  ctx: WorkspaceContext,
  dimension: MarketingDimension,
  period: { from: string; to: string },
) {
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_marketing_report", {
    p_org: ctx.organization.id,
    p_dimension: dimension,
    p_from: period.from,
    p_to: period.to,
  });
  const parsed = marketingReport.safeParse(error ? null : data);
  return parsed.success ? parsed.data : null;
}

/** Names of groups in the reader's language; names people typed stay as they are. */
export async function marketingGroupLabel(dimension: MarketingDimension, locale: string) {
  const t = await getTranslations({ locale, namespace: "marketingReport" });
  const channels = await getTranslations({ locale, namespace: "campaignPerformance" });
  const sources: Record<string, string> = attributionCopy(locale).sources;
  return (label: string | null) => {
    if (label === null) return t("none");
    if (dimension === "utm") return sources[label] ?? label;
    if (dimension === "channel" && channels.has(`channels.${label}` as "channels.meta"))
      return channels(`channels.${label}` as "channels.meta");
    return label;
  };
}

/** Today in the workspace's own time zone. */
export const workspaceToday = (timezone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone, dateStyle: "short" }).format(new Date());
