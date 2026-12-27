import { Alert } from "@/components/ui/feedback";
import { SecurityCard } from "@/features/profile/components";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PlatformProfileControls } from "./profile-photo-controls";
import { readOwnProfilePhoto } from "./profile-photo-storage";
import { AppearancePreferencesForm } from "./settings-personal-controls";
import { settingsPersonalCopy } from "./settings-personal-copy";

export async function SettingsAppearance({ locale }: { locale: string }) {
  return <AppearancePreferencesForm locale={locale} />;
}

export async function SettingsProfile({ locale }: { locale: string }) {
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  const c = settingsPersonalCopy(locale);
  const db = await createClient();
  const [{ data: factors, error }, avatarUrl] = await Promise.all([db.auth.mfa.listFactors(), readOwnProfilePhoto()]);
  const enabled = (factors?.totp ?? []).some((factor) => factor.status === "verified");

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <PlatformProfileControls
        locale={locale}
        name={summary.full_name ?? ""}
        email={summary.email}
        avatarUrl={avatarUrl}
      />
      {error ? (
        <Alert tone="warning">{c.mfaError}</Alert>
      ) : (
        <SecurityCard
          sessionVerified={summary.aal === "aal2"}
          mfaEnabled={enabled}
          mfaHref={"/mfa?next=" + encodeURIComponent("/admin/settings?tab=profile")}
        />
      )}
    </div>
  );
}
