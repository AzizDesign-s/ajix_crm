import { AutomationSchedulePanel } from "@/features/platform/automation-schedule-panel";
import { AutomationPreviewHistory } from "@/features/platform/automation-preview-history";
import { getAccessSummary } from "@/lib/auth/session";
import { AutomationDraftPanel } from "@/features/platform/automation-draft-panel";
import { canPlatform } from "@/lib/permissions";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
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

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "مواعيد الاشتراكات القادمة" : "Upcoming subscription deadlines" };
}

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
  const window = windows.find((n) => n === raw.window) ?? windows[0];
  const deadline = subscriptionDeadline(window, new Date());
  const db = deadline ? await createClient() : null;
  const result =
    db && deadline
      ? await db.from("subscriptions").select("id", { count: "exact", head: true }).or(deadline.filter)
      : null;
  const notesOpen = raw.draft !== undefined || raw.schedule !== undefined;
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("Upcoming subscription deadlines", "مواعيد الاشتراكات القادمة")}
        description={t(
          "See how many customers have a trial, billing period or grace period ending soon. This page only counts. It sends nothing and changes nothing.",
          "اعرف عدد العملاء الذين تنتهي تجربتهم أو فترة فوترتهم أو فترة سماحهم قريبًا. هذه الصفحة تعرض العدد فقط، ولا ترسل شيئًا ولا تغيّر شيئًا.",
        )}
        actions={
          <Link href="/admin/subscriptions" className={buttonClass("outline")}>
            {t("Subscriptions", "الاشتراكات")}
          </Link>
        }
      />
      <Card>
        <CardHeader title={t("Ending soon", "تنتهي قريبًا")} />
        <CardBody className="space-y-4">
          <p className="text-sm text-muted">
            {t(
              "Includes active billing periods, trials and grace periods that end within the selected time window.",
              "تشمل فترات الفوترة النشطة والتجارب وفترات السماح التي تنتهي ضمن النطاق المحدد.",
            )}
          </p>
          <SegmentedGroup label={t("Period", "الفترة")}>
            {windows.map((n) => (
              <SegmentLink key={n} href={path + "?window=" + n} active={window === n}>
                {n === "7" ? t("Next 7 days", "الأيام السبعة المقبلة") : t("Next 30 days", "الأيام الثلاثون المقبلة")}
              </SegmentLink>
            ))}
          </SegmentedGroup>
          {result?.error || (deadline && typeof result?.count !== "number") ? (
            <ErrorState title={t("Could not count the subscriptions", "تعذر حساب الاشتراكات")} />
          ) : result && result.count !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-muted p-4">
              <p role="status" className="text-sm text-muted">
                {t("Subscriptions ending in this period:", "الاشتراكات التي تنتهي في هذه الفترة:")}
                <span className="block text-2xl font-semibold text-foreground tabular-nums">
                  {formatNumber(result.count, locale)}
                </span>
              </p>
              <Link href={"/admin/subscriptions?deadline=" + window} className={buttonClass("outline", "sm")}>
                {t("See the list", "عرض القائمة")}
              </Link>
            </div>
          ) : null}
        </CardBody>
      </Card>
      {canManageDrafts ? (
        <Disclosure
          label={t("Saved checks and daily count (optional)", "عمليات الفحص المحفوظة والعدد اليومي (اختياري)")}
          defaultOpen={notesOpen}
        >
          <div className="space-y-5">
            <p className="max-w-3xl text-sm text-muted">
              {t(
                "Keep a named check here to repeat it later, or let the CRM record its count once a day. A saved check never contacts a customer.",
                "احفظ هنا فحصًا باسم لتكراره لاحقًا، أو دع النظام يسجل عدده مرة في اليوم. لا يتواصل الفحص المحفوظ مع أي عميل.",
              )}
            </p>
            <div className="grid items-start gap-5 xl:grid-cols-2">
              <AutomationDraftPanel locale={locale} status={raw.draft} />
              <AutomationSchedulePanel locale={locale} result={raw.schedule} />
            </div>
            <AutomationPreviewHistory locale={locale} />
          </div>
        </Disclosure>
      ) : null}
    </div>
  );
}
