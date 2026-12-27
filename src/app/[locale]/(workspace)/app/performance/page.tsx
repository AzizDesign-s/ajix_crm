import { personalConversionRate, personalFollowupRate } from "@/features/reports/personal-conversion-model";
import { PersonalPerformanceDetails } from "@/features/reports/personal-performance-details";
import { MonthlyTargetForecast } from "@/features/reports/monthly-target-forecast";
import { WorkspaceGoals } from "@/features/reports/workspace-goals";
import { PersonalSalesTargetPanel } from "@/features/reports/personal-sales-target-panel";
import { BarChart3 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/utils";
import { WorkspaceAdminHeader } from "../workspace-admin-header";

const counts = z.number().int().nonnegative().nullable();
const data = z.object({
  from: z.iso.datetime({ offset: true }),
  through: z.iso.datetime({ offset: true }),
  timezone: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  leads: counts,
  cohort_converted: counts.optional(),
  won: counts,
  completed: counts,
  followups_completed: counts.optional(),
  followups_due: counts.optional(),
  followups_on_time: counts.optional(),
  won_value: z
    .string()
    .regex(/^[0-9]+(?:\.[0-9]+)?$/)
    .nullable(),
  other_currency_won: counts,
});
const ranges = ["7", "30", "90"] as const;
export async function generateMetadata() {
  const t = await getTranslations("workspacePersonalPerformance");
  return { title: t("title") };
}
export default async function PersonalPerformance({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await getWorkspace();
  const { locale } = await params;
  const t = await getTranslations("workspacePersonalPerformance");
  const raw = first((await searchParams).range);
  const range = ranges.find((value) => value === raw) ?? "30";
  const result = await (
    await createClient()
  ).rpc("workspace_personal_performance", { p_org: ctx.organization.id, p_days: Number(range) });
  const read = data.safeParse(result.error ? null : result.data);
  const value = (n: number | null) => (n === null ? t("unavailable") : formatNumber(n, locale));
  const conversion = personalConversionRate(
    read.success ? read.data.leads : null,
    read.success ? read.data.cohort_converted : null,
  );
  const followup = personalFollowupRate(
    read.success ? read.data.followups_due : null,
    read.success ? read.data.followups_on_time : null,
  );
  const kpis = read.success
    ? [
        { key: "leads" as const, value: value(read.data.leads) },
        { key: "won" as const, value: value(read.data.won) },
        { key: "completed" as const, value: value(read.data.completed) },
        {
          key: "value" as const,
          value:
            read.data.won_value === null
              ? t("unavailable")
              : formatCurrency(read.data.won_value, read.data.currency, locale),
        },
      ]
    : [];
  return (
    <>
      <WorkspaceAdminHeader icon={<BarChart3 />} title={t("title")} description={t("description")} />
      <nav aria-label={t("period")} className="mb-5 flex flex-wrap gap-2">
        {ranges.map((r) => (
          <Link
            key={r}
            href={"/app/performance?range=" + r}
            aria-current={range === r ? "page" : undefined}
            className={buttonClass(range === r ? "primary" : "outline", "sm")}
          >
            {t("days", { days: Number(r) })}
          </Link>
        ))}
      </nav>
      {!read.success ? (
        <ErrorState title={t("loadFailed")} />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">
            {t("dates", {
              from: formatDateTime(read.data.from, locale, read.data.timezone),
              through: formatDateTime(read.data.through, locale, read.data.timezone),
            })}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((k) => (
              <Card key={k.key}>
                <CardHeader title={t(k.key)} />
                <CardBody>
                  <p className="tabular text-2xl font-semibold">{k.value}</p>
                </CardBody>
              </Card>
            ))}
          </div>
          <PersonalPerformanceDetails
            org={ctx.organization.id}
            days={Number(range)}
            locale={locale}
            current={{
              leads: read.data.leads,
              won: read.data.won,
              completed: read.data.completed,
              converted: read.data.cohort_converted ?? null,
            }}
          />
          <Card className="mt-4">
            <CardHeader title={t("conversion")} description={t("conversionDefinition")} />
            <CardBody>
              <p className="tabular text-2xl font-semibold">
                {conversion.kind === "available"
                  ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
                      conversion.rate,
                    )
                  : t(conversion.kind === "empty" ? "conversionEmpty" : "unavailable")}
              </p>
              {conversion.kind === "available" ? (
                <p className="mt-2 text-sm text-muted">
                  {t("conversionCount", { converted: conversion.converted, total: conversion.total })}
                </p>
              ) : null}
            </CardBody>
          </Card>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader title={t("followupsCompleted")} description={t("followupsCompletedDefinition")} />
              <CardBody>
                <p className="tabular text-2xl font-semibold">{value(read.data.followups_completed ?? null)}</p>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t("followupsOnTime")} description={t("followupsDueDefinition")} />
              <CardBody>
                <p className="tabular text-2xl font-semibold">
                  {followup.kind === "available"
                    ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
                        followup.rate,
                      )
                    : t(followup.kind === "empty" ? "followupsEmpty" : "unavailable")}
                </p>
                {followup.kind === "available" ? (
                  <p className="mt-2 text-sm text-muted">
                    {t("followupsCount", { completed: followup.converted, total: followup.total })}
                  </p>
                ) : null}
              </CardBody>
            </Card>
          </div>
          <p className="mt-4 text-sm text-muted">{t("salesNote", { currency: read.data.currency })}</p>
          {read.data.other_currency_won !== null && read.data.other_currency_won > 0 && (
            <p className="mt-2 text-sm text-muted">{t("otherCurrency", { count: read.data.other_currency_won })}</p>
          )}
        </>
      )}
      {read.success ? (
        <div className="space-y-5">
          <PersonalSalesTargetPanel ctx={ctx} locale={locale} />
          <WorkspaceGoals ctx={ctx} locale={locale} mineOnly />
          <MonthlyTargetForecast ctx={ctx} locale={locale} scope="personal" />
        </div>
      ) : null}
    </>
  );
}
