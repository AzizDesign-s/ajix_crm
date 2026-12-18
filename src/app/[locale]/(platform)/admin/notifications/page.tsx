import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { MarkAllReadButton } from "@/features/shell/notification-actions";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";

export default async function PlatformNotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requirePlatform();
  const t = await getTranslations("notifications");
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, title, body, read_at, created_at")
    .eq("user_id", access.userId)
    .is("organization_id", null)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = data ?? [];
  const unread = rows.filter((n) => !n.read_at).length;
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("unread", { count: unread })}
        actions={<MarkAllReadButton disabled={unread === 0} />}
      />
      {rows.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map((n) => (
              <li key={n.id} className={cn("px-5 py-3", !n.read_at && "bg-primary-soft/30")}>
                <p className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</p>
                {n.body ? <p className="text-xs text-muted">{n.body}</p> : null}
                <p className="text-2xs text-muted">{formatDateTime(n.created_at, locale)}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
