import { ShieldCheck } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { WorkspaceWelcomeCard } from "@/features/profile/workspace-welcome-card";
import { WorkspaceLandingSettings } from "@/features/profile/workspace-landing-settings";
import { OwnJobCard } from "@/features/profile/own-job-card";
import { FormatPreferencesForm } from "@/components/format-preferences";
import { getWorkspace } from "@/lib/auth/workspace";
import { workspaceFormats } from "@/lib/format-preferences";
import { personalFormats } from "@/lib/format-request";
import { DisplayCopyCard } from "@/features/profile/display-copy-card";
import { saveProfileTheme } from "@/features/profile/actions";
import { ProfileView } from "@/features/profile/profile-view";
import { AppearancePreferencesForm } from "@/features/platform/settings-personal-controls";

export async function generateMetadata() {
  const t = await getTranslations("profile");
  return { title: t("title") };
}

export default async function ProfilePage() {
  const [security, locale, ctx, formats] = await Promise.all([
    getTranslations("workspaceSecurityCenter"),
    getLocale(),
    getWorkspace(),
    personalFormats(),
  ]);
  return (
    <ProfileView
      mfaNext="/app/profile"
      job={<OwnJobCard locale={locale} />}
      securityLink={
        <Link href="/app/security" className={buttonClass("outline", "sm")}>
          <ShieldCheck aria-hidden />
          {security("title")}
        </Link>
      }
      display={
        <>
          <div id="preferences" className="scroll-mt-24">
            <AppearancePreferencesForm locale={locale} onTheme={saveProfileTheme} />
          </div>
          <FormatPreferencesForm saved={formats} workspace={workspaceFormats(ctx.settings)} />
          <DisplayCopyCard />
        </>
      }
      start={
        <>
          <WorkspaceLandingSettings />
          <WorkspaceWelcomeCard />
        </>
      }
    />
  );
}
