import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Alert } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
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
import { AuthenticatorManager } from "./authenticator-manager";

/** Shared profile screen used by both the customer workspace and the platform portal. */
export async function ProfileView({ mfaNext }: { mfaNext: string }) {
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
  return (
    <>
      <PageHeader title={t("title")} description={profile?.email} />
      <div className="grid gap-4 xl:grid-cols-2">
        <RecordForm
          schema="profile"
          sections={[
            {
              title: t("personal"),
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
                  options: (["system", "light", "dark"] as const).map((v) => ({ value: v, label: t(`themes.${v}`) })),
                },
              ],
            },
          ]}
          defaultValues={profile ?? {}}
          action={save}
          submitLabel={tc("saveChanges")}
        />
        <div className="space-y-4">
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
          {savedAppearance ? <AccountAppearanceControls saved={savedAppearance} /> : null}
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
        </div>
      </div>
    </>
  );
}
