import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { PageHeader } from "@/components/ui/page-header";
import { TIMEZONES } from "@/config/site";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { saveProfile } from "./actions";
import { SecurityCard } from "./components";

/** Shared profile screen used by both the customer workspace and the platform portal. */
export async function ProfileView({ mfaNext }: { mfaNext: string }) {
  const summary = await getAccessSummary();
  if (!summary) return go("/login");
  const t = await getTranslations("profile");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const [{ data: profile }, { data: factors }] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, phone, locale, timezone, theme, email")
      .eq("id", summary.user_id)
      .single(),
    supabase.auth.mfa.listFactors(),
  ]);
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
        <SecurityCard mfaEnabled={mfaEnabled} mfaHref={`/mfa?next=${encodeURIComponent(mfaNext)}`} />
      </div>
    </>
  );
}
