import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { memberNameMap } from "@/features/crm/lookups";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNumber } from "@/lib/utils";

const history = z.object({
  everyone: z.boolean(),
  rows: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]),
        at: z.string(),
        actorId: z.string().nullable(),
        entity: z.string(),
        rows: z.number().nullable(),
        format: z.string(),
      }),
    )
    .max(50),
});

export async function generateMetadata() {
  const t = await getTranslations("recordExport");
  return { title: t("history") };
}

export default async function ExportHistoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  const t = await getTranslations("recordExport");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const result = await supabase.rpc("workspace_export_history", { p_org: ctx.organization.id });
  const parsed = history.safeParse(result.error ? null : result.data);
  const names = await memberNameMap(ctx.organization.id);
  const entityName = (entity: string) =>
    ["leads", "contacts", "companies", "deals", "products", "reports"].includes(entity) ? tn(entity) : t("other");
  return (
    <OptimusCreateFrame title={t("history")} description={t("historyDescription")} icon={<Download />}>
      <Card>
        {!parsed.success ? (
          <ErrorState title={t("historyUnavailable")} />
        ) : !parsed.data.rows.length ? (
          <EmptyState title={t("historyEmpty")} icon={<Download />} />
        ) : (
          <>
            <p className="border-b border-border px-5 py-3 text-xs text-muted">
              {parsed.data.everyone ? t("historyEveryone") : t("historyOwn")}
            </p>
            <ul className="divide-y divide-border">
              {parsed.data.rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium">
                      {entityName(row.entity === "report" ? "reports" : row.entity)} · {row.format.toUpperCase()}
                    </p>
                    <p className="text-xs text-muted">
                      {(row.actorId && names.get(row.actorId)) || "-"} ·{" "}
                      <time dateTime={row.at}>{formatDateTime(row.at, locale, ctx.organization.timezone)}</time>
                    </p>
                  </div>
                  <span className="text-muted">
                    {row.rows === null ? "—" : t("rows", { count: formatNumber(row.rows, locale) })}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </OptimusCreateFrame>
  );
}
