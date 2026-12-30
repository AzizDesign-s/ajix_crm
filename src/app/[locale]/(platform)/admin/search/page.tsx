import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { SearchInput } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/feedback";
import { readPlatformRecordMatches } from "@/features/platform/platform-record-search-read";
import {
  platformSearchCopy,
  platformSearchQuery,
  searchablePlatformSources,
} from "@/features/platform/platform-record-search";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import type { SearchParams } from "@/lib/list-params";

const limitPerSource = 10;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "البحث في سجلات المنصة" : "Search platform records" };
}

export default async function RecordSearch({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform();
  const { locale } = await params;
  const raw = await searchParams;
  const query = platformSearchQuery(raw);
  const sources = searchablePlatformSources(access);
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const title = t("Search platform records", "البحث في سجلات المنصة");
  const copy = platformSearchCopy(locale);
  const type = typeof raw.type === "string" && sources.some((source) => source.key === raw.type) ? raw.type : "";
  const results = await readPlatformRecordMatches(access, query.pattern, limitPerSource, type);
  return (
    <>
      <PageHeader
        title={title}
        description={t(
          "Find organizations by name or by a person’s name, email or phone, and packages and invoice numbers. Up to 10 results per section.",
          "ابحث عن المؤسسات بالاسم أو باسم شخص أو بريده أو هاتفه، وعن الباقات وأرقام الفواتير. حتى 10 نتائج لكل قسم.",
        )}
      />
      {!sources.length ? (
        <EmptyState
          title={t("No searchable sections are available for your role.", "لا توجد أقسام قابلة للبحث لدورك.")}
        />
      ) : (
        <form
          method="get"
          role="search"
          className="mb-6 flex min-w-0 flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-4 sm:p-5"
        >
          <FormField
            label={t("Name, email, phone or invoice number", "الاسم أو البريد أو الهاتف أو رقم الفاتورة")}
            className="min-w-0 basis-full sm:flex-1"
            htmlFor="admin-search"
          >
            <SearchInput
              id="admin-search"
              name="q"
              defaultValue={query.input}
              minLength={2}
              maxLength={80}
              required
              dir="auto"
            />
          </FormField>
          <FormField label={t("Record type", "نوع السجل")} className="min-w-44 grow sm:grow-0">
            <Select
              name="type"
              defaultValue={type}
              placeholder={t("All record types", "جميع أنواع السجلات")}
              options={sources.map((source) => ({ value: source.key, label: copy[source.key] }))}
            />
          </FormField>
          <Button type="submit" size="lg">
            {t("Search", "بحث")}
          </Button>
          {query.requested ? (
            <Link href="/admin/search" className={buttonClass("outline", "lg")}>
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
          {results.map(({ key, rows, error }) => (
            <Card key={key} className="min-w-0">
              <CardHeader
                title={copy[key]}
                description={!error ? t("Showing " + rows.length, "عدد النتائج المعروضة: " + rows.length) : undefined}
              />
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
                        <Link href={row.href} className="block font-medium break-words hover:underline">
                          <bdi>{row.label}</bdi>
                          {row.detail ? (
                            <span className="block text-13 font-normal text-muted">{row.detail}</span>
                          ) : null}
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
