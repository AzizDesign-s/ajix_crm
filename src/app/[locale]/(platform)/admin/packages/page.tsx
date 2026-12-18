import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { savePackage } from "@/features/platform/actions";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("packages") };
}

export default async function PackagesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requirePlatform("packages.manage");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data } = await supabase
    .from("packages")
    .select(
      "id, key, name, tier, is_available, current_version_id, package_versions!package_versions_package_id_fkey(id, version, monthly_price, annual_price, currency, user_limit, is_published)",
    )
    .order("created_at");
  type Pkg = NonNullable<typeof data>[number] & {
    package_versions: {
      id: string;
      version: number;
      monthly_price: number | null;
      annual_price: number | null;
      currency: string;
      user_limit: number | null;
      is_published: boolean;
    }[];
  };
  async function create(values: Record<string, unknown>) {
    "use server";
    return savePackage(values);
  }
  return (
    <>
      <PageHeader title={tn("packages")} description={t("versionImmutable")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card>
          <ul className="divide-y divide-border">
            {((data ?? []) as unknown as Pkg[]).map((p) => {
              const current = p.package_versions.find((v) => v.id === p.current_version_id);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/packages/${p.id}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>{" "}
                    <Badge>{p.tier}</Badge> {!p.is_available ? <Badge tone="amber">{tc("disabled")}</Badge> : null}
                    <p className="text-xs text-muted">
                      {p.package_versions.length} {t("newVersion").toLowerCase()} ·{" "}
                      {current ? `v${current.version}` : t("draftVersion")}
                    </p>
                  </div>
                  {current ? (
                    <span className="tabular text-sm">
                      {formatCurrency(current.monthly_price, current.currency, locale)} /{" "}
                      {t("orgWizard.monthly").toLowerCase()}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
        <RecordForm
          schema="package"
          sections={[
            {
              title: t("packageNew"),
              fields: [
                { name: "name", label: tc("name"), required: true },
                { name: "key", label: "Key", required: true, hint: "e.g. growth-plus" },
                {
                  name: "tier",
                  label: "Tier",
                  type: "select",
                  required: true,
                  options: ["starter", "professional", "enterprise", "custom"].map((x) => ({ value: x, label: x })),
                },
                { name: "description", label: tc("description"), type: "textarea", span: 2 },
                { name: "is_available", label: tc("active"), type: "checkbox", span: 2 },
              ],
            },
          ]}
          defaultValues={{ tier: "professional", is_available: true }}
          action={create}
          redirectTo="/admin/packages/:id"
          submitLabel={tc("create")}
        />
      </div>
    </>
  );
}
