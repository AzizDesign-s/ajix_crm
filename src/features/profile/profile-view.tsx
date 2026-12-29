import { Palette, Rocket, ShieldCheck, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { RecordForm } from "@/components/forms/record-form";
import { Alert } from "@/components/ui/feedback";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { TIMEZONES } from "@/config/site";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { saveProfile } from "./actions";
import { SecurityCard } from "./components";
import { AccountAppearanceControls } from "./account-appearance-controls";
import { accountAppearance } from "./account-appearance-model";
import { PlatformProfileControls } from "@/features/platform/profile-photo-controls";
import { getWorkspacePhotoUser, readOwnWorkspacePhoto, workspacePhotoAvailable } from "./workspace-photo-storage";
import { getLocale } from "next-intl/server";
import { publicEnv } from "@/config/env";
import { authenticators } from "@/features/auth/authenticator-model";
import { ProfileSections } from "./profile-sections";
import { AuthenticatorManager } from "./authenticator-manager";

/** The signed-in person's own profile, in four sections. The page supplies what belongs to its workspace. */
export async function ProfileView({
  mfaNext,
  job,
  securityLink,
  display,
  start,
}: {
  mfaNext: string;
  job?: ReactNode;
  securityLink?: ReactNode;
  display?: ReactNode;
  start?: ReactNode;
}) {
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  const t = await getTranslations("profile");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const [{ data: profile }, { data: factors }] = await Promise.all([
    supabase.rpc("workspace_own_profile"),
    supabase.auth.mfa.listFactors(),
  ]);
  const [locale, photoUser, avatarUrl, photoAvailable] = await Promise.all([
    getLocale(),
    getWorkspacePhotoUser(true),
    readOwnWorkspacePhoto(),
    workspacePhotoAvailable(),
  ]);
  const savedAppearance = accountAppearance(summary.locale, summary.theme);
  const mfaEnabled = (factors?.totp ?? []).some((f) => f.status === "verified");
  async function save(values: Record<string, unknown>) {
    "use server";
    return saveProfile(values);
  }
  const sections = [
    { id: "personal", title: t("personal"), icon: <UserRound /> },
    { id: "security", title: t("security"), icon: <ShieldCheck /> },
    { id: "display", title: t("display"), icon: <Palette /> },
    ...(start ? [{ id: "start", title: t("startSection"), icon: <Rocket /> }] : []),
  ];
  return (
    <>
      <PageHeader title={t("title")} description={profile?.email} />
      <div className="grid items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] xl:gap-8">
        <ProfileSections label={t("sections")} items={sections} />
        <div className="min-w-0 space-y-10">
          <section id="personal" className="scroll-mt-24">
            <SectionHeader title={t("personal")} description={t("personalHint")} />
            <div className="space-y-5">
              {photoUser && photoAvailable ? (
                <PlatformProfileControls
                  locale={locale}
                  name={summary.full_name ?? summary.email}
                  email={summary.email}
                  avatarUrl={avatarUrl}
                  workspacePhotoOnly
                />
              ) : photoUser ? (
                <Alert>{t("workspacePhotoUnavailable")}</Alert>
              ) : null}
              <RecordForm
                schema="profile"
                sections={[
                  {
                    title: t("contactDetails"),
                    fields: [
                      { name: "full_name", label: tc("name"), required: true, span: 2 },
                      { name: "phone", label: tc("phone"), type: "tel" },
                      {
                        name: "timezone",
                        label: t("timezone"),
                        type: "select",
                        required: true,
                        options: TIMEZONES.map((z) => ({ value: z, label: z })),
                      },
                      {
                        name: "locale",
                        label: t("language"),
                        type: "select",
                        required: true,
                        options: [
                          { value: "en", label: "English" },
                          { value: "ar", label: "العربية" },
                        ],
                      },
                      {
                        name: "theme",
                        label: t("theme"),
                        type: "select",
                        required: true,
                        options: (["system", "light", "dark"] as const).map((v) => ({
                          value: v,
                          label: t(`themes.${v}`),
                        })),
                      },
                    ],
                  },
                ]}
                defaultValues={profile ?? {}}
                action={save}
                submitLabel={tc("saveChanges")}
              />
              {job}
            </div>
          </section>
          <section id="security" className="scroll-mt-24">
            <SectionHeader title={t("security")} description={t("securityHint")} actions={securityLink} />
            <SecurityCard
              sessionVerified={summary.aal === "aal2"}
              mfaEnabled={mfaEnabled}
              mfaHref={`/mfa?next=${encodeURIComponent(mfaNext)}`}
              authenticators={
                <AuthenticatorManager
                  items={authenticators(factors?.totp)}
                  verified={summary.aal === "aal2"}
                  mfaHref={`/mfa?next=${encodeURIComponent(mfaNext)}`}
                  supabaseUrl={publicEnv.NEXT_PUBLIC_SUPABASE_URL!}
                  supabaseKey={publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}
                />
              }
            />
          </section>
          <section id="display" className="scroll-mt-24">
            <SectionHeader title={t("display")} description={t("displayHint")} />
            <div className="space-y-5">
              {display}
              {savedAppearance ? <AccountAppearanceControls saved={savedAppearance} /> : null}
            </div>
          </section>
          {start ? (
            <section id="start" className="scroll-mt-24">
              <SectionHeader title={t("startSection")} description={t("startHint")} />
              <div className="space-y-5">{start}</div>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
