import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { notificationText } from "@/features/shell/notification-title";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { notificationPreferencesCopy } from "@/features/platform/notification-preferences-copy";
import { MarkPlatformInboxReadButton } from "@/features/platform/notification-preferences-form";
import { getPlatformInbox } from "@/features/platform/notification-preferences-read";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { cn, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

export default async function PlatformNotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requirePlatform();
  const t = await getTranslations("notifications");
  const c = notificationPreferencesCopy(locale);
  const { rows, failed } = await getPlatformInbox(100);
  const unread = rows.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHeader
        title={t("title")}
        description={failed ? undefined : t("unread", { count: unread })}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/settings?tab=notifications" className={buttonClass("outline")}>
              {c.settings}
            </Link>
            <MarkPlatformInboxReadButton disabled={failed || unread === 0} />
          </div>
        }
      />
      {failed ? (
        <Card>
          <ErrorState title={c.inboxError} />
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map((n) => (
              <li key={n.id} className={cn("px-5 py-3", !n.read_at && "bg-primary-soft/30")}>
                <p className={cn("text-sm", !n.read_at && "font-semibold")}>{notificationText(n.title, locale)}</p>
                {n.body ? <p className="text-xs text-muted">{notificationText(n.body, locale)}</p> : null}
                <p className="text-2xs text-muted">{formatDateTime(n.created_at, locale)}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
