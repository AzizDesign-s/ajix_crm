import { Monitor, Smartphone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { accountSessions } from "./account-session-model";
import { AccountSessionRecords } from "./account-session-records";
import { EndSessionButton } from "./end-session-button";

/** The caller's own signed-in sessions. Falls back to the earlier read-only list until the database supports it. */
export async function AccountSessions({ locale, timezone = "UTC" }: { locale: string; timezone?: string }) {
  const result = await (await createClient()).rpc("read_my_account_sessions");
  const parsed = accountSessions.safeParse(result.error ? null : result.data);
  if (!parsed.success) return <AccountSessionRecords locale={locale} />;
  const t = await getTranslations("accountSessions");
  const when = (value: string | null) => (value ? formatDateTime(value, locale, timezone) : t("notRecorded"));
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        <ul className="max-h-96 divide-y divide-border overflow-y-auto" tabIndex={0} aria-label={t("title")}>
          {parsed.data.sessions.map((s) => {
            const device = s.device ?? t("unknownDevice");
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-muted text-muted [&_svg]:size-4"
                >
                  {/iphone|android|ipad|mobile/i.test(device) ? <Smartphone /> : <Monitor />}
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <bdi>{device}</bdi>
                    {s.current ? <Badge tone="green">{t("current")}</Badge> : null}
                    {s.verified ? <Badge>{t("twoFactor")}</Badge> : null}
                  </p>
                  <p className="text-xs text-muted">{t("started", { date: when(s.created_at) })}</p>
                  <p className="text-xs text-muted">{t("lastRenewed", { date: when(s.last_used_at) })}</p>
                  {s.ip ? (
                    <p className="text-xs text-muted">
                      {t("ip")} <bdi dir="ltr">{s.ip}</bdi>
                    </p>
                  ) : null}
                </div>
                {s.current ? null : <EndSessionButton session={s.id} label={device} />}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">{t("note", { timezone })}</p>
      </CardBody>
    </Card>
  );
}
