import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { OptimusPackageForm } from "@/features/platform/optimus-package-form";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { OptimusCommercialHeader as PageHeader } from "@/features/platform/optimus-commercial-ui";
import { commercialCopy } from "@/features/platform/commercial-copy";
import { PackageVersionEditor, type VersionSeed } from "@/features/platform/package-version-editor";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate } from "@/lib/utils";

export default async function PackageDetail({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale, id } = await params;
  await requirePlatform("packages.manage");
  const view = first((await searchParams).view);
  const c = commercialCopy(locale);
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const db = await createClient();
  const path = "/admin/packages/" + id;
  const [
    { data: pkg, error: pkgError },
    { data: versions, error: versionsError },
    { data: modules, error: modulesError },
  ] = await Promise.all([
    db
      .from("packages")
      .select("id,key,name,tier,description,is_available,current_version_id")
      .eq("id", id)
      .maybeSingle(),
    db
      .from("package_versions")
      .select(
        "id,version,currency,monthly_price,annual_price,user_limit,storage_limit_mb,trial_days,notes,is_published,published_at,package_version_modules(module_key,inclusion)",
      )
      .eq("package_id", id)
      .order("version", { ascending: false }),
    db.from("modules").select("key,name,name_ar,category").order("sort_order"),
  ]);
  if (pkgError || versionsError || modulesError)
    return (
      <ErrorState
        title={c.loadFailed}
        body={c.loadHelp}
        action={
          <a
            href={"/" + locale + path + (view === "details" || view === "pricing" ? "?view=" + view : "")}
            className={buttonClass("outline")}
          >
            {c.retry}
          </a>
        }
      />
    );
  if (!pkg) notFound();
  const list = versions ?? [];
  const draft = list.find((v) => !v.is_published);
  const live = list.find((v) => v.id === pkg.current_version_id && v.is_published);
  const source = draft ?? live;
  const namedModules = (modules ?? []).map((m) => ({ ...m, name: locale === "ar" ? m.name_ar || m.name : m.name }));
  const moduleLabels = new Map(namedModules.map((m) => [m.key, m.name]));
  const seed: VersionSeed | null = source
    ? { ...source, modules: Object.fromEntries(source.package_version_modules.map((m) => [m.module_key, m.inclusion])) }
    : null;
  const price = (value: number | null, currency: string) =>
    value === null ? c.noPrice : formatCurrency(value, currency, locale);

  return (
    <>
      <PageHeader
        area="packages"
        title={pkg.name}
        description={pkg.description ?? undefined}
        breadcrumbs={[{ label: tn("packages"), href: "/admin/packages" }, { label: pkg.name }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {view ? (
              <Link href={path} className={buttonClass("ghost")}>
                {c.viewHistory}
              </Link>
            ) : null}
            {view !== "details" ? (
              <Link href={path + "?view=details"} className={buttonClass("outline")}>
                {c.editPackage}
              </Link>
            ) : null}
            {view !== "pricing" ? (
              <Link href={path + "?view=pricing"} className={buttonClass()}>
                {draft ? c.editDraft : live ? c.startVersion : c.buildVersion}
              </Link>
            ) : null}
          </div>
        }
      />
      {view === "details" ? (
        <OptimusPackageForm initial={pkg} />
      ) : view === "pricing" ? (
        <div className="max-w-4xl">
          <PackageVersionEditor
            key={source?.id ?? "new"}
            packageId={pkg.id}
            modules={namedModules}
            source={seed}
            draftId={draft?.id}
          />
        </div>
      ) : (
        <Card>
          <CardHeader title={c.viewHistory} />
          {!list.length ? <EmptyState title={c.noVersions} body={c.noPackagesBody} /> : null}
          <ul className="divide-y divide-border">
            {list.map((v) => (
              <li key={v.id} className="space-y-2 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  v{v.version}
                  <Badge tone={v.is_published ? "green" : "slate"}>{v.is_published ? t("published") : c.draft}</Badge>
                  {live?.id === v.id ? <Badge tone="indigo">{c.publishedSummary}</Badge> : null}
                </div>
                <p className="text-sm text-muted">
                  {c.monthly}: {price(v.monthly_price, v.currency)} · {c.annual}: {price(v.annual_price, v.currency)} ·{" "}
                  {t("userLimit")}: {v.user_limit ?? "—"} · {t("trialDays")}: {v.trial_days}
                  {v.published_at ? " · " + formatDate(v.published_at, locale) : ""}
                </p>
                <ul className="flex flex-wrap gap-2">
                  {v.package_version_modules.map((m) => (
                    <li key={m.module_key}>
                      <Badge>
                        {moduleLabels.get(m.module_key) ?? m.module_key}
                        {m.inclusion === "optional" ? " · " + t("optionalModule") : ""}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
