import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { FeatureFlagToggle, NewFeatureFlagForm, PlatformSettingEditor } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("platformSettings") };
}

export default async function PlatformSettingsPage() {
  await requirePlatform("settings.manage");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const [{ data: settings }, { data: flags }] = await Promise.all([
    supabase.from("platform_settings").select("key, value").order("key"),
    supabase.from("feature_flags").select("key, description, is_enabled").order("key"),
  ]);
  return (
    <>
      <PageHeader title={tn("platformSettings")} />
      <Alert className="mb-4">{t("settingsNote")}</Alert>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <h2 className="text-sm font-semibold">{t("settingsGroups")}</h2>
          {(settings ?? []).map((s) => (
            <Card key={s.key}>
              <CardHeader title={s.key} />
              <CardBody>
                <PlatformSettingEditor settingKey={s.key} value={s.value} />
              </CardBody>
            </Card>
          ))}
        </div>
        <Card className="self-start">
          <CardHeader title={t("featureFlags")} />
          <ul className="divide-y divide-border">
            {(flags ?? []).map((f) => (
              <li key={f.key} className="flex items-center gap-3 px-5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-xs">{f.key}</p>
                  <p className="text-xs text-muted">{f.description}</p>
                </div>
                <FeatureFlagToggle flagKey={f.key} enabled={f.is_enabled} />
              </li>
            ))}
          </ul>
          <NewFeatureFlagForm />
        </Card>
      </div>
    </>
  );
}
