import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { CURRENCIES } from "@/config/site";
import { PackageVersionEditor } from "@/features/platform/components";
import { requirePlatform } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export default async function PackageDetail({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requirePlatform("packages.manage");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const [{ data: pkg }, { data: versions }, { data: modules }] = await Promise.all([
    supabase.from("packages").select("id, name, tier, description, current_version_id").eq("id", id).maybeSingle(),
    supabase
      .from("package_versions")
      .select(
        "id, version, currency, monthly_price, annual_price, user_limit, storage_limit_mb, trial_days, notes, is_published, published_at, package_version_modules(module_key, inclusion)",
      )
      .eq("package_id", id)
      .order("version", { ascending: false }),
    supabase.from("modules").select("key, name, category").order("sort_order"),
  ]);
  if (!pkg) notFound();
  type V = NonNullable<typeof versions>[number] & {
    package_version_modules: { module_key: string; inclusion: string }[];
  };
  const list = (versions ?? []) as unknown as V[];
  const draft = list.find((v) => !v.is_published) ?? null;
  return (
    <>
      <PageHeader
        title={pkg.name}
        description={pkg.description ?? undefined}
        breadcrumbs={[{ label: tn("packages"), href: "/admin/packages" }, { label: pkg.name }]}
      />
      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <PackageVersionEditor
          packageId={pkg.id}
          currencies={[...CURRENCIES]}
          modules={modules ?? []}
          draft={
            draft
              ? {
                  ...draft,
                  modules: Object.fromEntries(draft.package_version_modules.map((m) => [m.module_key, m.inclusion])),
                }
              : null
          }
        />
        <Card>
          <CardHeader title={t("history")} />
          <ul className="divide-y divide-border">
            {list.map((v) => (
              <li key={v.id} className="px-5 py-3 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  v{v.version}{" "}
                  {v.is_published ? <Badge tone="green">{t("published")}</Badge> : <Badge>{t("draftVersion")}</Badge>}
                  {v.id === pkg.current_version_id ? <Badge tone="indigo">current</Badge> : null}
                </p>
                <p className="text-xs text-muted">
                  {formatCurrency(v.monthly_price, v.currency, locale)} /{" "}
                  {formatCurrency(v.annual_price, v.currency, locale)} · {t("userLimit")} {v.user_limit ?? "∞"} ·{" "}
                  {t("trialDays")} {v.trial_days}
                  {v.published_at ? ` · ${formatDate(v.published_at, locale)}` : ""}
                </p>
                <p className="mt-1 text-xs">
                  {v.package_version_modules
                    .map((m) => `${m.module_key}${m.inclusion === "optional" ? "*" : ""}`)
                    .join(", ")}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
