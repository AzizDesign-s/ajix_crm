import { WorkspaceSeatSummary } from "./workspace-seat-summary";
import { getTranslations } from "next-intl/server";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { OptimusTable } from "@/components/platform/optimus-table";
import { organizationOptimusCopy } from "@/features/platform/organization-optimus-copy";
import { platformUsageCopy } from "@/features/platform/platform-usage-copy";
import { workspaceUsageHistory } from "./workspace-usage-history-model";
import { createClient } from "@/lib/supabase/server";
import { formatBytes, formatNumber } from "@/lib/utils";

export async function WorkspaceUsageHistory({ orgId, locale }: { orgId: string; locale: string }) {
  const db = await createClient();
  const [{ data, error }, common] = await Promise.all([
    db.rpc("platform_workspace_usage_history", { p_org: orgId }),
    getTranslations("common"),
  ]);
  const result = workspaceUsageHistory.safeParse(data);
  const c = platformUsageCopy(locale);
  const ui = organizationOptimusCopy(locale);
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const unavailable = tr("Workspace history is unavailable", "سجل مساحة العمل غير متاح");
  const title = tr("Workspace usage history", "سجل استخدام مساحة العمل");
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  return (
    <>
      <WorkspaceSeatSummary orgId={orgId} locale={locale} scope="platform" />
      <Card className="mt-4" id="workspace-history">
        <CardHeader
          title={result.success ? title + ": " + result.data.workspace : title}
          description={tr(
            "Recorded UTC days only, within the last 30 days. Days without a snapshot aren't shown.",
            "الأيام المسجلة فقط بالتوقيت العالمي خلال آخر 30 يوماً. لا تظهر الأيام التي لم تُسجل فيها لقطة.",
          )}
        />
        {error || !result.success ? (
          <ErrorState title={unavailable} />
        ) : result.data.rows.length === 0 ? (
          <EmptyState title={c.historyEmpty} />
        ) : (
          <OptimusTable
            id="workspace-usage-history"
            labels={{ columns: ui.customize, reset: ui.reset, empty: c.historyEmpty }}
            columns={[
              { key: "day", label: common("date") + " (UTC)", required: true },
              { key: "seats", label: c.seats },
              { key: "storage", label: c.storage },
            ]}
            rows={result.data.rows.map((row) => ({
              key: row.day_utc,
              cells: {
                day: <time dateTime={row.day_utc}>{date.format(new Date(row.day_utc + "T00:00:00Z"))}</time>,
                seats: formatNumber(row.active_seats, locale),
                storage: formatBytes(row.storage_bytes),
              },
            }))}
          />
        )}
      </Card>
    </>
  );
}
