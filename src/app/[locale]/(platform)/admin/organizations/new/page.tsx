import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame, optimusCreateButtonClass } from "@/components/platform/optimus-create-form";
import { CURRENCIES, TIMEZONES } from "@/config/site";
import { ProvisionWizard } from "@/features/platform/components";
import { organizationOptimusCopy } from "@/features/platform/organization-optimus-copy";
import { organizationAdminCopy } from "@/features/platform/organization-admin-copy";
import { getRegionalDefaults } from "@/features/platform/settings-config-read";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("admin");
  return { title: t("newOrganization") };
}

export default async function NewOrganizationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const access = await requirePlatform("organizations.manage");
  const copy = organizationAdminCopy(locale);
  const [t, tn] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const supabase = await createClient();
  const [versions, modules, defaults] = await Promise.all([
    supabase
      .from("package_versions")
      .select(
        "id, version, currency, monthly_price, annual_price, packages!package_versions_package_id_fkey(name, is_available, current_version_id), package_version_modules(module_key, inclusion)",
      )
      .eq("is_published", true)
      .order("created_at", { ascending: false }),
    supabase.from("modules").select("key,name,name_ar").eq("is_available", true),
    getRegionalDefaults(),
  ]);
  const names = new Map(
    (modules.data ?? []).map((module) => [module.key, locale === "ar" ? (module.name_ar ?? module.name) : module.name]),
  );
  type Version = {
    id: string;
    version: number;
    currency: string;
    monthly_price: number | null;
    annual_price: number | null;
    packages: { name: string; is_available: boolean; current_version_id: string | null } | null;
    package_version_modules: { module_key: string; inclusion: string }[];
  };
  const options = ((versions.data ?? []) as unknown as Version[])
    .filter((version) => version.packages?.is_available && version.packages.current_version_id === version.id)
    .map((version) => ({
      id: version.id,
      label: version.packages?.name + " · " + t("orgWizard.packageVersion", { version: version.version }),
      currency: version.currency,
      monthly: version.monthly_price,
      annual: version.annual_price,
      optional: version.package_version_modules
        .filter((module) => module.inclusion === "optional" && names.has(module.module_key))
        .map((module) => ({ key: module.module_key, name: names.get(module.module_key) ?? module.module_key })),
    }));
  const pageTitle = t("newOrganization");
  const pageDescription = organizationOptimusCopy(locale).intro;
  const breadcrumbs = (
    <Breadcrumb items={[{ label: tn("organizations"), href: "/admin/organizations" }, { label: pageTitle }]} />
  );
  const pageActions = (
    <Link href="/admin/organizations" className={optimusCreateButtonClass("secondary")}>
      <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
      {locale === "ar" ? "العودة إلى المؤسسات" : "Back to organizations"}
    </Link>
  );
  if (versions.error || modules.error)
    return (
      <OptimusCreateFrame
        title={pageTitle}
        description={pageDescription}
        breadcrumbs={breadcrumbs}
        actions={pageActions}
      >
        <Card>
          <ErrorState
            title={copy.loadError}
            action={
              <Link href="/admin/organizations/new" className={buttonClass("outline")}>
                {copy.retry}
              </Link>
            }
          />
        </Card>
      </OptimusCreateFrame>
    );
  if (!options.length)
    return (
      <OptimusCreateFrame
        title={pageTitle}
        description={pageDescription}
        breadcrumbs={breadcrumbs}
        actions={pageActions}
      >
        <Card>
          <EmptyState
            title={copy.noPackage}
            body={copy.packageHelp}
            action={
              canPlatform(access, "packages.manage") ? (
                <Link href="/admin/packages" className={buttonClass("outline")}>
                  {tn("packages")}
                </Link>
              ) : undefined
            }
          />
        </Card>
      </OptimusCreateFrame>
    );
  return (
    <ProvisionWizard
      pageTitle={pageTitle}
      pageDescription={pageDescription}
      breadcrumbs={breadcrumbs}
      pageActions={pageActions}
      regionalDefaults={defaults}
      canReadPackages={canPlatform(access, "packages.read")}
      versions={options}
      timezones={[...TIMEZONES]}
      currencies={[...CURRENCIES]}
    />
  );
}
