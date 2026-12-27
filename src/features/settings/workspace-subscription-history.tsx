import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/utils";
import {
  historyEventKey,
  subscriptionHistoryNavigation,
  subscriptionHistorySnapshot,
} from "./workspace-subscription-model";

export async function WorkspaceSubscriptionHistory({
  raw,
  page,
  baseHref,
  locale,
  timezone,
  currentOnly = false,
}: {
  raw: unknown;
  page: number;
  baseHref: string;
  locale: string;
  timezone?: string;
  currentOnly?: boolean;
}) {
  const t = await getTranslations("workspaceSubscriptionDetails");
  const ta = await getTranslations("admin");
  const tc = await getTranslations("common");
  const parsed = subscriptionHistorySnapshot.safeParse(raw);
  const nav = parsed.success ? subscriptionHistoryNavigation(page, parsed.data.total) : null;
  const rows = parsed.success ? parsed.data.rows : [];
  const href = (p: number) => baseHref + (baseHref.includes("?") ? "&" : "?") + "historyPage=" + p;
  return (
    <Card>
      <CardHeader title={ta("history")} description={t(currentOnly ? "historyCurrent" : "historyHint")} />
      <CardBody className="space-y-3">
        {!nav ? (
          <ErrorState title={t("historyFailed")} />
        ) : nav.outside ? (
          <EmptyState
            title={t("historyPageUnavailable")}
            action={
              <Link href={baseHref} className={buttonClass("outline", "sm")}>
                {t("first")}
              </Link>
            }
          />
        ) : !rows.length ? (
          <EmptyState title={t("historyEmpty")} />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((h) => {
              const event = historyEventKey(h.event);
              return (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 break-words">
                    {event ? t("events." + event) : <bdi>{h.event.replace(/_/g, " ")}</bdi>}
                  </span>
                  {h.to_status ? <StatusBadge status={h.to_status} label={ta("subStatus." + h.to_status)} /> : null}
                  <span className="text-xs text-muted">{formatDateTime(h.created_at, locale, timezone)}</span>
                </li>
              );
            })}
          </ul>
        )}
        {nav && !nav.outside && nav.pages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {nav.previous ? (
              <Link href={href(page - 1)} className={buttonClass("outline", "sm")}>
                {tc("previous")}
              </Link>
            ) : (
              <span />
            )}
            <p className="text-xs text-muted">{t("historyPage", { page, pages: nav.pages })}</p>
            {nav.next ? (
              <Link href={href(page + 1)} className={buttonClass("outline", "sm")}>
                {tc("next")}
              </Link>
            ) : (
              <span />
            )}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
