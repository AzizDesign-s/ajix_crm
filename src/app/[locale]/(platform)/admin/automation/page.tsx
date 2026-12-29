import { AutomationSchedulePanel } from "@/features/platform/automation-schedule-panel";
import { AutomationPreviewHistory } from "@/features/platform/automation-preview-history";
import { getAccessSummary } from "@/lib/auth/session";
import { AutomationDraftPanel } from "@/features/platform/automation-draft-panel";
import { canPlatform } from "@/lib/permissions";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedGroup, SegmentLink } from "@/components/ui/segmented";
import { subscriptionDeadline } from "@/features/platform/subscription-deadlines";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import type { SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

const path = "/admin/automation";
const windows = ["7", "30"] as const;

export default async function AutomationPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePlatform("subscriptions.read");
  const canManageDrafts = canPlatform(access, "settings.manage") && (await getAccessSummary())?.aal === "aal2";
  const { locale } = await params;
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const raw = await searchParams;
  const selected = windows.find((n) => n === raw.window);
  const window = selected ?? windows[0];
  const deadline = selected ? subscriptionDeadline(selected, new Date()) : null;
  const db = deadline ? await createClient() : null;
  const result =
    db && deadline
      ? await db.from("subscriptions").select("id", { count: "exact", head: true }).or(deadline.filter)
      : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("Automation preview", "معاينة الأتمتة")}
        description={t(
          "Preview which subscriptions a deadline rule would match. It does not send notifications, start a job, or change data.",
          "عاين الاشتراكات التي تطابق قاعدة المواعيد. لا ترسل المعاينة إشعارات ولا تبدأ مهمة ولا تغيّر البيانات.",
        )}
        actions={
          <Link href="/admin/subscriptions" className={buttonClass("outline")}>
            {t("Subscriptions", "الاشتراكات")}
          </Link>
        }
      />
      <Card>
        <CardHeader title={t("Subscription deadline rule", "قاعدة مواعيد الاشتراكات")} />
        <CardBody className="space-y-4">
          <p className="text-sm text-muted">
            {t(
              "Includes active billing periods, trials and grace periods that end within the selected time window.",
              "تشمل فترات الفوترة النشطة والتجارب وفترات السماح التي تنتهي ضمن النطاق المحدد.",
            )}
          </p>
          <SegmentedGroup label={t("Preview window", "نطاق المعاينة")}>
            {windows.map((n) => (
              <SegmentLink key={n} href={path + "?window=" + n} active={selected === n}>
                {n === "7" ? t("Next 7 days", "الأيام السبعة المقبلة") : t("Next 30 days", "الأيام الثلاثون المقبلة")}
              </SegmentLink>
            ))}
          </SegmentedGroup>
          {result?.error || (deadline && typeof result?.count !== "number") ? (
            <ErrorState title={t("Could not preview this rule", "تعذرت معاينة القاعدة")} />
          ) : result && result.count !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-muted p-4">
              <p role="status" className="text-sm text-muted">
                {t("Matching subscriptions:", "الاشتراكات المطابقة:")}
                <span className="block text-2xl font-semibold text-foreground tabular-nums">
                  {formatNumber(result.count, locale)}
                </span>
              </p>
              <Link href={"/admin/subscriptions?deadline=" + window} className={buttonClass("outline", "sm")}>
                {t("Review matches", "مراجعة النتائج")}
              </Link>
            </div>
          ) : (
            <p className="text-sm text-muted">
              {t("Choose a window to see how many subscriptions match.", "اختر نطاقًا لمعرفة عدد الاشتراكات المطابقة.")}
            </p>
          )}
        </CardBody>
      </Card>
      {canManageDrafts ? (
        <>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <AutomationDraftPanel locale={locale} status={raw.draft} />
            <AutomationSchedulePanel locale={locale} result={raw.schedule} />
          </div>
          <AutomationPreviewHistory locale={locale} />
        </>
      ) : null}
    </div>
  );
}
