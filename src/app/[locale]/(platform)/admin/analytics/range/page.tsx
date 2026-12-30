import { AnalyticsSavedReports } from "@/features/platform/analytics-saved-reports";
import { AnalyticsShareLink } from "@/features/platform/analytics-share-link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Figures } from "@/components/ui/figures";
import { FormField } from "@/components/ui/form-field";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/feedback";
import { analyticsDateRange, analyticsDateRangeResult, reportMetrics } from "@/features/platform/analytics-date-range";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { requestedAnalyticsCurrency } from "@/features/platform/analytics-currency";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "التحليلات حسب التاريخ" : "Analytics by date" };
}

export default async function AnalyticsRange({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePlatform("analytics.read");
  const { locale } = await params;
  const raw = await searchParams;
  const input = analyticsDateRange(raw);
  const ar = locale === "ar";
  const code = input.state === "valid" ? input.rpc.p_currency : requestedAnalyticsCurrency(first(raw.currency));
  const response =
    input.state === "valid" ? await (await createClient()).rpc("platform_analytics_date_range", input.rpc) : null;
  const parsed = analyticsDateRangeResult.safeParse(response?.error ? null : response?.data);
  const result = parsed.success && parsed.data.currency === code ? parsed.data : null;
  const title = ar ? "تقرير حسب الفترة" : "Custom date range report";
  const range = ar
    ? "الفترة المحددة مقابل الفترة السابقة مباشرةً وبعدد الأيام نفسه. التواريخ شاملة وحدود الأيام بالتوقيت العالمي."
    : "Compare the selected range with the immediately preceding period of equal length. Dates are inclusive, with UTC day boundaries.";
  const labels = ar
    ? ["المؤسسات الجديدة", "المبالغ المفوترة", "المبالغ المحصلة"]
    : ["New organizations", "Invoiced", "Collected"];
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={range}
        breadcrumbs={[
          { label: ar ? "التحليلات" : "Analytics", href: "/admin/analytics?currency=" + code },
          { label: title },
        ]}
        actions={
          <Link href="/admin/analytics/schedule" className={buttonClass("outline")}>
            {ar ? "جدول التحديث" : "Report refresh schedule"}
          </Link>
        }
      />
      <Card>
        <CardBody className="space-y-4">
          <form method="get" className="flex flex-wrap items-end gap-4">
            <input type="hidden" name="currency" value={code} />
            <FormField label={ar ? "من (UTC)" : "From (UTC)"} className="basis-44" required>
              <Input name="from" type="date" defaultValue={first(raw.from)} />
            </FormField>
            <FormField label={ar ? "حتى (UTC)" : "Through (UTC)"} className="basis-44" required>
              <Input name="through" type="date" defaultValue={first(raw.through)} />
            </FormField>
            <fieldset className="min-w-0 text-sm">
              <legend className="mb-1.5 font-medium">{ar ? "المقاييس" : "Metrics (all by default)"}</legend>
              <div className="flex flex-wrap gap-2">
                {reportMetrics.map((key, i) => (
                  <label
                    className="flex h-10 cursor-pointer items-center gap-2 rounded-md border border-border px-3 has-checked:border-action has-checked:bg-primary-soft"
                    key={key}
                  >
                    <input
                      type="checkbox"
                      name="metric"
                      value={key}
                      defaultChecked={input.state === "invalid" || input.metrics.includes(key)}
                    />
                    {labels[i]}
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className={buttonClass("primary")}>
              {ar ? "عرض التقرير" : "Run report"}
            </button>
          </form>
          <p className="text-sm text-muted">
            {ar
              ? "366 يومًا كحد أقصى. المبالغ بالعملة المحددة دون تحويل؛ أعداد المؤسسات تشمل المنصة كلها."
              : "Maximum 366 days. Monetary totals use the selected currency without conversion; organization counts are platform-wide."}{" "}
            <bdi>{code}</bdi>
          </p>
          {input.state === "invalid" ? (
            <Alert tone="warning">
              {ar ? "أدخل نطاقًا صالحًا لا يتضمن تواريخ مستقبلية." : "Enter a valid date range with no future dates."}
            </Alert>
          ) : null}
          {response && !result ? (
            <Alert tone="warning">
              {response.error?.code === "22023"
                ? ar
                  ? "الفترة أو العملة غير متاحة."
                  : "The date range or currency is unavailable."
                : ar
                  ? "التقرير غير متاح حاليًا."
                  : "The date range report is currently unavailable."}
            </Alert>
          ) : null}
        </CardBody>
      </Card>
      <AnalyticsSavedReports
        locale={locale}
        current={
          result && input.state === "valid"
            ? {
                from: input.rpc.p_from,
                through: input.rpc.p_through,
                currency: input.rpc.p_currency,
                metrics: input.metrics,
              }
            : undefined
        }
      />
      {result && input.state === "valid" ? (
        <>
          <SectionHeader
            title={ar ? "النتائج" : "Results"}
            actions={
              <a href={"/api/admin/analytics-range.csv?" + input.query} className={buttonClass("outline", "sm")}>
                {ar ? "تنزيل CSV" : "Download CSV"}
              </a>
            }
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { name: ar ? "الفترة المحددة" : "Selected period", row: result.current },
              { name: ar ? "الفترة السابقة" : "Previous period", row: result.prior },
            ].map(({ name, row }) => (
              <Card key={name}>
                <CardHeader title={name} description={row.from + " / " + row.through} />
                <CardBody>
                  <Figures
                    items={input.metrics.map((metric) => ({
                      label: labels[reportMetrics.indexOf(metric)],
                      value:
                        metric === "new_organizations"
                          ? formatNumber(row[metric], locale)
                          : formatCurrency(row[metric], code, locale),
                    }))}
                  />
                </CardBody>
              </Card>
            ))}
          </div>
          <AnalyticsShareLink
            locale={locale}
            configuration={{
              from: input.rpc.p_from,
              through: input.rpc.p_through,
              currency: input.rpc.p_currency,
              metrics: input.metrics,
            }}
          />
        </>
      ) : null}
    </div>
  );
}
