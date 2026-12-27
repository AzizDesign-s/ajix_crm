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
    <div className="mx-auto max-w-6xl min-w-0 [&>div]:items-start [&>div]:gap-5 [&>header]:rounded-xl [&>header]:border [&>header]:bg-surface [&>header]:p-5 sm:[&>header]:p-6">
      <ProfileView mfaNext="/app/profile" />
      <section className="mt-5">
        <OwnJobCard locale={locale} />
      </section>
      <section id="preferences" className="mt-5 scroll-mt-20">
        <AppearancePreferencesForm locale={locale} />
      </section>
      <section className="mt-5">
        <FormatPreferencesForm saved={formats} workspace={workspaceFormats(ctx.settings)} />
      </section>
      <section className="mt-5">
        <DisplayCopyCard />
      </section>
      <p className="my-5">
        <Link href="/app/security" className={buttonClass("outline", "sm")}>
          <ShieldCheck aria-hidden />
          {security("title")}
        </Link>
      </p>
      <WorkspaceWelcomeCard />
      <WorkspaceLandingSettings />
    </div>
  );
}
