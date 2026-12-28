import { PageHeader } from "@/components/ui/page-header";
import { personalConversionRate, personalFollowupRate } from "@/features/reports/personal-conversion-model";
import { PersonalPerformanceDetails, readPersonalDetails } from "@/features/reports/personal-performance-details";
import { MonthlyTargetForecast } from "@/features/reports/monthly-target-forecast";
import { WorkspaceGoals } from "@/features/reports/workspace-goals";
import { PersonalSalesTargetPanel } from "@/features/reports/personal-sales-target-panel";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Banknote, CircleCheck, Trophy, UserPlus } from "lucide-react";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { Meter } from "@/components/ui/figures";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { ErrorState } from "@/components/ui/feedback";
import { getWorkspace } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/utils";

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
  const db = await createClient();
  const [result, details] = await Promise.all([
    db.rpc("workspace_personal_performance", { p_org: ctx.organization.id, p_days: Number(range) }),
    readPersonalDetails(ctx.organization.id, Number(range)),
  ]);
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
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const month = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  /** The last six months behind a card, only when every month may be seen. */
  const history = (key: "leads" | "won" | "completed") => {
    const points = (details?.months ?? []).flatMap((row) =>
      typeof row[key] === "number"
        ? [{ label: month.format(new Date(row.month + "-01T00:00:00Z")), value: row[key] }]
        : [],
    );
    return points.length === 6 && points.some((point) => point.value > 0)
      ? { name: t(key), measure: t(key), shape: "trend" as const, points }
      : undefined;
  };
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <SegmentedGroup label={t("period")}>
            {ranges.map((r) => (
              <SegmentLink key={r} href={"/app/performance?range=" + r} active={range === r}>
                {t("days", { days: Number(r) })}
              </SegmentLink>
            ))}
          </SegmentedGroup>
        }
      />
      {!read.success ? (
        <ErrorState title={t("loadFailed")} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {t("dates", {
              from: formatDateTime(read.data.from, locale, read.data.timezone),
              through: formatDateTime(read.data.through, locale, read.data.timezone),
            })}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              color="people"
              icon={<UserPlus />}
              label={t("leads")}
              value={value(read.data.leads)}
              detail={history("leads")}
            />
            <StatCard
              color="progress"
              icon={<Trophy />}
              label={t("won")}
              value={value(read.data.won)}
              detail={history("won")}
            />
            <StatCard
              color="documents"
              icon={<CircleCheck />}
              label={t("completed")}
              value={value(read.data.completed)}
              detail={history("completed")}
            />
            <StatCard
              color="money"
              icon={<Banknote />}
              label={t("value")}
              value={
                read.data.won_value === null
                  ? t("unavailable")
                  : formatCurrency(read.data.won_value, read.data.currency, locale)
              }
            />
          </div>
          <p className="text-13 text-muted">
            {t("salesNote", { currency: read.data.currency })}{" "}
            {read.data.other_currency_won !== null && read.data.other_currency_won > 0
              ? t("otherCurrency", { count: read.data.other_currency_won })
              : null}
          </p>
          <PersonalPerformanceDetails
            data={details}
            days={Number(range)}
            locale={locale}
            current={{
              leads: read.data.leads,
              won: read.data.won,
              completed: read.data.completed,
              converted: read.data.cohort_converted ?? null,
            }}
          />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Card>
              <CardHeader title={t("conversion")} description={t("conversionDefinition")} />
              <CardBody className="space-y-2">
                <p
                  className={conversion.kind === "available" ? "tabular text-2xl font-semibold" : "text-sm text-muted"}
                >
                  {conversion.kind === "available"
                    ? percent.format(conversion.rate)
                    : t(conversion.kind === "empty" ? "conversionEmpty" : "unavailable")}
                </p>
                {conversion.kind === "available" ? (
                  <>
                    <Meter label={t("conversion")} percent={conversion.rate * 100} />
                    <p className="text-sm text-muted">
                      {t("conversionCount", { converted: conversion.converted, total: conversion.total })}
                    </p>
                  </>
                ) : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t("followupsOnTime")} description={t("followupsDueDefinition")} />
              <CardBody className="space-y-2">
                <p className={followup.kind === "available" ? "tabular text-2xl font-semibold" : "text-sm text-muted"}>
                  {followup.kind === "available"
                    ? percent.format(followup.rate)
                    : t(followup.kind === "empty" ? "followupsEmpty" : "unavailable")}
                </p>
                {followup.kind === "available" ? (
                  <>
                    <Meter label={t("followupsOnTime")} percent={followup.rate * 100} />
                    <p className="text-sm text-muted">
                      {t("followupsCount", { completed: followup.converted, total: followup.total })}
                    </p>
                  </>
                ) : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t("followupsCompleted")} description={t("followupsCompletedDefinition")} />
              <CardBody>
                <p className="tabular text-2xl font-semibold">{value(read.data.followups_completed ?? null)}</p>
              </CardBody>
            </Card>
          </div>
          <PersonalSalesTargetPanel ctx={ctx} locale={locale} />
          <WorkspaceGoals ctx={ctx} locale={locale} mineOnly />
          <MonthlyTargetForecast ctx={ctx} locale={locale} scope="personal" />
        </div>
      )}
    </>
  );
}
