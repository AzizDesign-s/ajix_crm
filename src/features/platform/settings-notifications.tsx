import { Card } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { requirePlatform } from "@/lib/auth/platform";
import { canPlatform } from "@/lib/permissions";
import { NotificationCenterPanel } from "./notification-center-panel";
import { notificationPreferencesCopy } from "./notification-preferences-copy";
import { NotificationDisplayForm } from "./notification-preferences-form";
import { getPlatformNotificationPreferences } from "./notification-preferences-read";

export default async function SettingsNotifications({ locale }: { locale: string }) {
  const access = await requirePlatform();
  const c = notificationPreferencesCopy(locale);
  const settings = await getPlatformNotificationPreferences();
  const canManage = canPlatform(access, "settings.manage");
  return (
    <div className="space-y-4">
      {settings ? (
        <>
          <NotificationDisplayForm settings={settings} scope="personal" />
          {canManage ? <NotificationDisplayForm settings={settings} scope="default" /> : null}
        </>
      ) : (
        <Card>
          <ErrorState title={c.error} />
        </Card>
      )}
      <NotificationCenterPanel locale={locale} canManage={canManage} />
      <Alert>{c.notAvailable}</Alert>
    </div>
  );
}
