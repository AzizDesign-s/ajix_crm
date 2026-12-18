import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { CURRENCIES, TIMEZONES } from "@/config/site";
import { ProvisionWizard } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("admin");
  return { title: t("newOrganization") };
}

export default async function NewOrganizationPage() {
  await requirePlatform("organizations.manage");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const [{ data: versions }, { data: modules }] = await Promise.all([
    supabase
      .from("package_versions")
      .select(
        "id, version, currency, monthly_price, annual_price, packages!package_versions_package_id_fkey(name, is_available), package_version_modules(module_key, inclusion)",
      )
      .eq("is_published", true)
      .order("created_at", { ascending: false }),
    supabase.from("modules").select("key, name"),
  ]);
  const moduleName = new Map((modules ?? []).map((m) => [m.key, m.name]));
  type V = {
    id: string;
    version: number;
    currency: string;
    monthly_price: number | null;
    annual_price: number | null;
    packages: { name: string; is_available: boolean } | null;
    package_version_modules: { module_key: string; inclusion: string }[];
  };
  const options = ((versions ?? []) as unknown as V[])
    .filter((v) => v.packages?.is_available)
    .map((v) => ({
      id: v.id,
      label: `${v.packages?.name} · ${t("orgWizard.packageVersion", { version: v.version })}`,
      currency: v.currency,
      monthly: v.monthly_price,
      annual: v.annual_price,
      optional: v.package_version_modules
        .filter((m) => m.inclusion === "optional")
        .map((m) => ({ key: m.module_key, name: moduleName.get(m.module_key) ?? m.module_key })),
    }));
  return (
    <>
      <PageHeader
        title={t("newOrganization")}
        breadcrumbs={[{ label: tn("organizations"), href: "/admin/organizations" }, { label: t("newOrganization") }]}
      />
      <ProvisionWizard versions={options} timezones={[...TIMEZONES]} currencies={[...CURRENCIES]} />
    </>
  );
}
