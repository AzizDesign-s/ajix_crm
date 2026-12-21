import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";

import { MarkAllReadButton } from "@/features/shell/notification-actions";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

export default async function NotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  const t = await getTranslations("notifications");
  const tc = await getTranslations("errors");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, title, body, link, read_at, created_at")
    .or(`organization_id.eq.${ctx.organization.id},organization_id.is.null`)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = data ?? [];
  const unread = rows.filter((n) => !n.read_at).length;
  const safeLink = (l: string | null) => (l && l.startsWith("/") && !l.startsWith("//") ? l : null);
  return (
    <>
      <OptimusCommercialHeader
        list
        area="announcements"
        title={t("title")}
        description={error ? undefined : t("unread", { count: unread })}
        actions={<MarkAllReadButton disabled={Boolean(error) || unread === 0} />}
      />
      {error ? (
        <ErrorState title={tc("errorTitle")} body={tc("errorBody")} />
      ) : rows.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map((n) => {
              const href = safeLink(n.link);
              const inner = (
                <>
                  <p className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</p>
                  {n.body ? (
                    <p className="text-sm break-words text-muted" dir="auto">
                      {n.body}
                    </p>
                  ) : null}
                  <p className="mt-0.5 text-2xs text-muted">
                    {formatDateTime(n.created_at, locale, ctx.organization.timezone)}
                  </p>
                </>
              );
              return (
                <li key={n.id} className={cn("px-5 py-3", !n.read_at && "bg-primary-soft/30")}>
                  {href ? (
                    <Link href={href} className="block min-h-11 rounded-md hover:underline">
                      {inner}
                    </Link>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
