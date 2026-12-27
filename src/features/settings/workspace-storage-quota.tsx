import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/feedback";
import type { WorkspaceContext } from "@/lib/permissions";
import { formatBytes } from "@/lib/utils";
import { workspaceTrackedStorage } from "./workspace-data-management-model";
import { workspaceStorageProgress } from "./workspace-subscription-model";

export function WorkspaceStorageQuota({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  return <StorageQuotaDetails storage={workspaceTrackedStorage(ctx)} locale={locale} />;
}

export async function StorageQuotaDetails({
  storage,
  locale,
}: {
  storage: { used: number; limit: number | null } | null;
  locale: string;
}) {
  const t = await getTranslations("workspaceSubscriptionDetails");
  const progress = workspaceStorageProgress(storage);
  if (!storage)
    return (
      <p role="status" className="text-sm text-muted">
        {t("unavailable")}
      </p>
    );
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  return (
    <section className="mt-4 space-y-2">
      <h3 className="text-sm font-medium">{t("storage")}</h3>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">{t("used")}</dt>
          <dd>{formatBytes(storage.used)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t("limit")}</dt>
          <dd>{storage.limit === null ? t("noQuota") : formatBytes(storage.limit)}</dd>
        </div>
        {progress ? (
          <div>
            <dt className="text-xs text-muted">{t("remaining")}</dt>
            <dd>{formatBytes(progress.remaining)}</dd>
          </div>
        ) : null}
      </dl>
      {progress ? (
        <div className="space-y-1">
          <meter
            className="h-3 w-full"
            min={0}
            max={progress.limit}
            value={progress.meterValue}
            high={progress.limit * 0.8}
            aria-label={t("storage")}
          />
          <p className="text-xs text-muted">{percent.format(progress.ratio)}</p>
          {progress.state === "near" ? (
            <Alert tone="warning">{t("near")}</Alert>
          ) : progress.state === "full" ? (
            <Alert tone="warning">{t("full")}</Alert>
          ) : null}
        </div>
      ) : null}
      <p className="text-xs text-muted">{t("storageHint")}</p>
    </section>
  );
}
