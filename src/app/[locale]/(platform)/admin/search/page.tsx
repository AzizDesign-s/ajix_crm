import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { platformSearchQuery, searchablePlatformSources } from "@/features/platform/platform-record-search";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import type { SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";

const limitPerSource = 10;
type SourceKey = "organizations" | "packages" | "billing";
type SearchRow = { id: string; name?: string; invoice_number?: string };

export default async function RecordSearch({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform();
  const { locale } = await params;
  const query = platformSearchQuery(await searchParams);
  const sources = searchablePlatformSources(access);
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const title = t("Search platform records", "البحث في سجلات المنصة");
  const copy: Record<SourceKey, string> = {
    organizations: t("Organizations", "المؤسسات"),
    packages: t("Packages", "الباقات"),
    billing: t("Invoices", "الفواتير"),
  };
  const db = query.pattern && sources.length ? await createClient() : null;
  const results = db
    ? await Promise.all(
        sources.map(async (source) => {
          const { data, error } = await db
            .from(source.table)
            .select("id," + source.label)
            .ilike(source.label, query.pattern)
            .order(source.label)
            .order("id")
            .limit(limitPerSource);
          return { source, rows: (data ?? []) as unknown as SearchRow[], error: !!error };
        }),
      )
    : [];
  return (
    <>
      <PageHeader
        title={title}
        description={t(
          "Find organizations, packages and invoice numbers you can access. Up to 10 results per section.",
          "ابحث عن المؤسسات والباقات وأرقام الفواتير التي تملك صلاحية عرضها. حتى 10 نتائج لكل قسم.",
        )}
      />
      {!sources.length ? (
        <EmptyState
          title={t("No searchable sections are available for your role.", "لا توجد أقسام قابلة للبحث لدورك.")}
        />
      ) : (
        <form method="get" role="search" className="mb-5 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 sm:max-w-md">
            <span className="mb-1 block text-sm font-medium">
              {t("Name or invoice number", "الاسم أو رقم الفاتورة")}
            </span>
            <Input name="q" type="search" defaultValue={query.input} minLength={2} maxLength={80} required />
          </label>
          <Button type="submit">{t("Search", "بحث")}</Button>
          {query.requested ? (
            <Link href="/admin/search" className={buttonClass("outline")}>
              {t("Clear", "مسح")}
            </Link>
          ) : null}
        </form>
      )}
      {sources.length && query.requested && !query.pattern ? (
        <p role="status" className="text-sm text-muted">
          {t("Enter a name or reference of at least 2 characters.", "أدخل اسماً أو مرجعاً من حرفين على الأقل.")}
        </p>
      ) : null}
      {results.length ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {results.map(({ source, rows, error }) => (
            <Card key={source.key}>
              <CardHeader title={copy[source.key]} />
              <CardBody>
                {error ? (
                  <p role="status" className="text-sm text-muted">
                    {t("Could not load this section.", "تعذر تحميل هذا القسم.")}
                  </p>
                ) : !rows.length ? (
                  <p className="text-sm text-muted">{t("No matches.", "لا توجد نتائج.")}</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {rows.map((row) => (
                      <li key={row.id} className="py-2">
                        <Link href={source.url + encodeURIComponent(row.id)} className="font-medium hover:underline">
                          <bdi>{row[source.label]}</bdi>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      ) : null}
    </>
  );
}
