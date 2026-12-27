import { getTranslations } from "next-intl/server";
import { Archive, Download, FileUp } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/lib/permissions";
import { formatNumber } from "@/lib/utils";
import { getAccessSummary } from "@/lib/auth/session";
import { MAX_FULL_EXPORT_ROWS } from "@/lib/full-workspace-export";
import { FullExportButton } from "./full-export-button";
import { MAX_IMPORT_ROWS } from "@/lib/import";
import { MAX_WORKSPACE_EXPORT_ROWS } from "@/lib/workspace-export";
import { workspaceDataTools } from "./workspace-data-management-model";
import { StorageBreakdown } from "./storage-breakdown";
import { WorkspaceStorageQuota } from "./workspace-storage-quota";

export async function WorkspaceDataManagement({ ctx, locale }: { ctx: WorkspaceContext; locale: string }) {
  const [t, nav, full, access] = await Promise.all([
    getTranslations("workspaceDataManagement"),
    getTranslations("nav"),
    getTranslations("fullExport"),
    getAccessSummary(),
  ]);
  const aal = access?.aal;
  const license = await (
    await createClient()
  )
    .from("organization_memberships")
    .select("license_key")
    .eq("organization_id", ctx.organization.id)
    .eq("id", ctx.membership.id)
    .eq("user_id", ctx.userId)
    .eq("status", "active")
    .maybeSingle();
  const tools = workspaceDataTools(ctx, license.error ? null : license.data?.license_key);
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title={t("tools")} description={t("toolsHint")} />
        <CardBody className="space-y-4">
          {tools.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {tools.map(({ module, importHref, exportHref }) => (
                <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={module}>
                  <span className="text-sm font-medium">{nav(module)}</span>
                  <div className="flex flex-wrap gap-2">
                    {importHref && (
                      <Link href={importHref} className={buttonClass("outline", "sm")}>
                        <FileUp aria-hidden />
                        {t("import")}
                      </Link>
                    )}
                    {exportHref && (
                      <a href={exportHref} className={buttonClass("outline", "sm")}>
                        <Download aria-hidden />
                        {t("export")}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-sm text-muted">
              {t("noTools")}
            </p>
          )}
          {tools.some((tool) => tool.importHref) && (
            <p className="text-xs text-muted">{t("importLimit", { rows: formatNumber(MAX_IMPORT_ROWS, locale) })}</p>
          )}
          {tools.some((tool) => tool.exportHref) && (
            <p className="text-xs text-muted">
              {t("exportLimit", { rows: formatNumber(MAX_WORKSPACE_EXPORT_ROWS, locale) })}
            </p>
          )}
        </CardBody>
      </Card>
      {ctx.role.is_superuser ? (
        <Card>
          <CardHeader title={full("title")} description={full("description")} />
          <CardBody className="space-y-3">
            <p className="text-xs text-muted">{full("limits", { rows: formatNumber(MAX_FULL_EXPORT_ROWS, locale) })}</p>
            {aal === "aal2" ? (
              <FullExportButton />
            ) : (
              <p className="text-sm text-muted">
                {full("needsTwoFactor")}{" "}
                <Link href="/app/security" className="text-primary hover:underline">
                  {full("openSecurity")}
                </Link>
              </p>
            )}
          </CardBody>
        </Card>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Archive className="size-4" aria-hidden />
                {t("storage")}
              </span>
            }
            description={t("storageHint")}
          />
          <CardBody>
            <WorkspaceStorageQuota ctx={ctx} locale={locale} />
            <StorageBreakdown org={ctx.organization.id} locale={locale} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("handling")} />
          <CardBody className="space-y-2 text-sm text-muted">
            <p>{t("verify")}</p>
            <p>{t("boundaries")}</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
