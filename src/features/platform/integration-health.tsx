import { Card, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { integrationHealthState } from "./integration-health-model";

const en = {
  title: "System Health & Jobs",
  intro:
    "Read-only activity recorded by the database. Known QA fixtures are excluded. This does not verify scheduler uptime or provider connectivity.",
  scope:
    "Jobs show current queue and failure states; webhook counts cover the 24 hours before this snapshot. Last recorded times can be older.",
  correlation: "The Jobs and Webhooks lists can show QA fixtures that are excluded from this health snapshot.",
  retry: "Refresh snapshot",
  error: "The system activity snapshot could not be loaded.",
  empty: "No activity in this health snapshot.",
  asOf: "Snapshot (UTC)",
  queued: "Queued jobs (includes scheduled)",
  due: "Jobs eligible to run now",
  oldest: "Oldest eligible run time",
  failed: "Failed jobs",
  dead: "Dead jobs",
  success: "Last successful job completion",
  noSuccess: "No successful completion recorded",
  none: "None",
  received: "Webhooks received in the last 24 hours",
  failedHooks: "Failed webhooks in that period",
  rejected: "Rejected webhooks in that period",
  latest: "Last webhook received",
  worker: "Last recorded worker run",
  workerSuccess: "Last successful worker run",
  workerNever: "No worker run recorded",
  outcomes: { succeeded: "Succeeded", degraded: "Degraded", failed: "Failed" },
  jobs: "Browse jobs",
  hooks: "Browse webhooks",
};
const ar: typeof en = {
  title: "حالة النظام والمهام",
  intro:
    "نشاط للقراءة فقط مسجل في قاعدة البيانات. لا تشمل البيانات عينات الاختبار المعروفة. لا يؤكد هذا العرض تشغيل المجدول أو اتصال موفري الخدمات.",
  scope:
    "تعرض المهام حالات قائمة الانتظار والإخفاق الحالية. تغطي أعداد إشعارات الويب آخر 24 ساعة قبل هذه اللقطة، وقد تكون آخر الأوقات المسجلة أقدم من ذلك.",
  correlation: "قد تعرض قائمتا المهام وإشعارات الويب بيانات الاختبار المستبعدة من لقطة الحالة.",
  retry: "تحديث البيانات",
  error: "تعذر تحميل بيانات نشاط النظام.",
  empty: "لا يوجد نشاط ضمن لقطة الحالة هذه.",
  asOf: "وقت الالتقاط (UTC)",
  queued: "المهام في قائمة الانتظار (بما فيها المجدولة)",
  due: "المهام المؤهلة للتشغيل الآن",
  oldest: "أقدم وقت تشغيل مؤهل",
  failed: "المهام الفاشلة",
  dead: "المهام المتوقفة نهائيًا",
  success: "آخر إكمال ناجح لمهمة",
  noSuccess: "لم يُسجَّل إكمال ناجح",
  none: "لا يوجد",
  received: "إشعارات الويب المستلمة خلال آخر 24 ساعة",
  failedHooks: "إشعارات الويب الفاشلة خلال الفترة",
  rejected: "إشعارات الويب المرفوضة خلال الفترة",
  latest: "آخر إشعار ويب مستلم",
  worker: "آخر تشغيل مسجل للعامل",
  workerSuccess: "آخر تشغيل ناجح للعامل",
  workerNever: "لم يُسجَّل أي تشغيل للعامل",
  outcomes: { succeeded: "ناجح", degraded: "نجاح جزئي", failed: "فشل" },
  jobs: "استعراض المهام",
  hooks: "استعراض إشعارات الويب",
};
export function integrationHealthCopy(locale: string) {
  return locale === "ar" ? ar : en;
}

export async function IntegrationHealth({ locale }: { locale: string }) {
  const c = integrationHealthCopy(locale);
  const href = "/" + locale + "/admin/integrations?tab=health";
  const { data, error } = await (await createClient()).rpc("platform_integration_health");
  const view = integrationHealthState(data, Boolean(error));
  const refresh = (
    <a href={href} className={buttonClass("outline", "sm")}>
      {c.retry}
    </a>
  );
  const date = (value: string | null, fallback = c.none) => (value ? formatDateTime(value, locale, "UTC") : fallback);
  return (
    <Card>
      <CardHeader
        title={c.title}
        description={c.intro}
        actions={refresh}
        className="flex-wrap gap-3 px-4 py-4 sm:px-6 sm:py-5"
      />
      <div className="space-y-1 px-4 pt-4 pb-3 text-xs text-muted sm:px-6 sm:pt-5">
        {view.state !== "error" && (
          <p>
            {c.asOf}: {date(view.snapshot.as_of)}
          </p>
        )}
        <p>{c.scope}</p>
        <p>{c.correlation}</p>
      </div>
      {view.state === "error" ? (
        <ErrorState title={c.error} />
      ) : view.state === "empty" ? (
        <EmptyState title={c.empty} />
      ) : (
        <>
          <dl className="grid gap-3 px-4 pb-5 sm:grid-cols-2 sm:px-6 sm:pb-6 xl:grid-cols-3">
            {(
              [
                [
                  c.worker,
                  view.snapshot.worker
                    ? c.outcomes[view.snapshot.worker.outcome] + " · " + date(view.snapshot.worker.last_finished_at)
                    : c.workerNever,
                ],
                [c.workerSuccess, date(view.snapshot.worker?.last_success_at ?? null)],
                [c.queued, view.snapshot.jobs.queued],
                [c.due, view.snapshot.jobs.due],
                [c.oldest, date(view.snapshot.jobs.oldest_due)],
                [c.failed, view.snapshot.jobs.failed],
                [c.dead, view.snapshot.jobs.dead],
                [c.success, date(view.snapshot.jobs.latest_success, c.noSuccess)],
                [c.received, view.snapshot.webhooks.recent],
                [c.failedHooks, view.snapshot.webhooks.failed],
                [c.rejected, view.snapshot.webhooks.rejected],
                [c.latest, date(view.snapshot.webhooks.latest_received)],
              ] as const
            ).map(([label, value]) => (
              <div className="min-w-0 rounded-xl border border-border bg-surface-muted/35 px-4 py-3.5" key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 text-sm font-semibold">
                  {typeof value === "number" ? formatNumber(value, locale) : value}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border px-4 py-4 sm:px-6">
        <Link href="/admin/integrations?tab=jobs" className={buttonClass("outline", "sm")}>
          {c.jobs}
        </Link>
        <Link href="/admin/integrations" className={buttonClass("outline", "sm")}>
          {c.hooks}
        </Link>
      </div>
    </Card>
  );
}
