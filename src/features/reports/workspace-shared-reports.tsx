"use client";

import { WorkspacePresetChoices } from "@/components/data-table/workspace-preset-choices";
import { reportPresetSettings } from "@/components/data-table/workspace-preset-model";
import { Link } from "@/i18n/navigation";
import { savedCustomReportHref } from "./workspace-report-range-model";
import { savedReportHref } from "./workspace-saved-report-model";

/** Report settings shared with everyone, a team or a role. Each reader still sees only their own permitted data. */
export function WorkspaceSharedReports({
  org,
  current,
  availableKinds,
}: {
  org: string;
  current?: { report: string; days: number } | { report: string; from: string; to: string };
  availableKinds: string[];
}) {
  return (
    <WorkspacePresetChoices
      kind="reports"
      scope={org}
      report={current}
      renderShared={(row) => {
        const settings = reportPresetSettings.safeParse(row.settings);
        const value = settings.success && availableKinds.includes(settings.data.report) ? settings.data : null;
        const href = !value
          ? null
          : "days" in value
            ? savedReportHref(value.report, value.days)
            : savedCustomReportHref(value.report, value.from, value.to);
        return href ? (
          <Link href={href} className="font-medium hover:underline">
            <bdi>{row.name}</bdi>
          </Link>
        ) : (
          <bdi className="text-muted">{row.name}</bdi>
        );
      }}
    />
  );
}
