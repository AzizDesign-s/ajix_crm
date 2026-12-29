import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { signInHistory } from "./account-session-model";

/** The caller's own recorded sign-ins; hidden until the database supports it. */
export async function SignInHistory({ locale, timezone = "UTC" }: { locale: string; timezone?: string }) {
  const result = await (await createClient()).rpc("read_my_sign_ins");
  const rows = signInHistory.safeParse(result.error ? null : result.data);
  if (!rows.success) return null;
  const t = await getTranslations("accountSessions");
  return (
    <Card>
      <CardHeader title={t("historyTitle")} description={t("historyDescription")} />
      <CardBody>
        {rows.data.length ? (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto" tabIndex={0} aria-label={t("historyTitle")}>
            {rows.data.map((row) => (
              <li key={row.at + row.ip} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  <bdi>{row.device ?? t("unknownDevice")}</bdi>
                  {row.current ? <Badge tone="green">{t("current")}</Badge> : null}
                  {row.new_device ? <Badge tone="amber">{t("newDevice")}</Badge> : null}
                </span>
                <span className="text-xs text-muted">
                  {formatDateTime(row.at, locale, timezone)}
                  {row.ip ? (
                    <>
                      {" · "}
                      <bdi dir="ltr">{row.ip}</bdi>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("historyEmpty")}</p>
        )}
      </CardBody>
    </Card>
  );
}
