import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getWorkspace } from "@/lib/auth/workspace";
import type { ImportEntity } from "@/lib/import";
import { createClient } from "@/lib/supabase/server";
import { canUseImport } from "./safety";

export async function ImportHistory({ entity }: { entity: ImportEntity }) {
  const [ctx, t, locale] = await Promise.all([getWorkspace(), getTranslations("imports"), getLocale()]);
  if (!canUseImport(ctx, entity, false)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("import_jobs")
    .select("id,created_at,status,total_rows,imported_rows,invalid_rows,duplicate_rows,failed_rows")
    .eq("organization_id", ctx.organization.id)
    .eq("entity", entity)
    .order("created_at", { ascending: false })
    .limit(5);
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const status = (key: string) => {
    switch (key) {
      case "validated":
        return t("historyValidated");
      case "importing":
        return t("historyImporting");
      case "completed":
        return t("historyCompleted");
      case "completed_with_errors":
        return t("historyCompletedWithErrors");
      case "failed":
        return t("historyFailed");
      case "cancelled":
        return t("historyCancelled");
      default:
        return "";
    }
  };
  return (
    <Card>
      <CardHeader title={t("historyTitle")} description={t("historyDescription")} />
      <CardBody>
        {error ? (
          <p role="status" className="text-sm text-muted">
            {t("historyUnavailable")}
          </p>
        ) : data?.length ? (
          <ol className="divide-y divide-border">
            {data.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <span className="font-medium">{status(job.status)}</span>
                  {" · "}
                  <time dateTime={job.created_at}>{formatter.format(new Date(job.created_at))}</time>
                </div>
                <span className="text-xs text-muted">
                  {t("historyCounts", {
                    total: job.total_rows,
                    imported: job.imported_rows,
                    invalid: job.invalid_rows,
                    duplicates: job.duplicate_rows,
                    failed: job.failed_rows,
                  })}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">{t("historyEmpty")}</p>
        )}
      </CardBody>
    </Card>
  );
}
