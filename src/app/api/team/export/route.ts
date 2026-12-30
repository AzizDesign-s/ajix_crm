import { workspaceExportSameOrigin } from "@/lib/security/workspace-export-origin";
import { publicEnv } from "@/config/env";
import { getTranslations } from "next-intl/server";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { getAccessSummary } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { jsonError, requestIdOf } from "@/lib/http";
import {
  employeeDirectoryCsv,
  readEmployeeExportConfirmation,
} from "@/features/team/workspace-employee-directory-export-model";
export async function POST(request: Request) {
  const id = requestIdOf(request);
  if (
    !workspaceExportSameOrigin(request, publicEnv.NEXT_PUBLIC_APP_URL) ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return jsonError(403, "forbidden", "Confirm the directory export in your workspace.", id);
  const payload = await readEmployeeExportConfirmation(request);
  if (!payload) return jsonError(400, "invalid", "Invalid export request.", id);
  const resolved = await resolveWorkspace();
  if (!resolved.ok) return jsonError(resolved.status, "forbidden", "Workspace access required.", id);
  const ctx = resolved.ctx;
  if (!can(ctx, "team.read") || !can(ctx, "team.export") || (await getAccessSummary())?.aal !== "aal2")
    return jsonError(403, "forbidden", "Directory export permission and two-step sign-in are required.", id);
  const db = await createClient();
  const result = await db.rpc("workspace_export_employee_directory", { p_org: ctx.organization.id, p_confirm: true });
  if (result.error)
    return jsonError(
      result.error.code === "42501" ? 403 : 422,
      "export_unavailable",
      "Directory export unavailable.",
      id,
    );
  const t = await getTranslations({ locale: payload.locale, namespace: "workspaceEmployeeDirectoryExport" });
  const detail = await getTranslations({ locale: payload.locale, namespace: "workspaceEmployeeDetail" });
  const csv = employeeDirectoryCsv(
    result.data,
    {
      name: t("name"),
      job_title: t("jobTitle"),
      role: t("role"),
      team: t("team"),
      license: t("license"),
      status: t("status"),
    },
    (kind, key) => detail(`${kind === "license" ? "licenses" : "statuses"}.${key}`),
  );
  if (csv === null) return jsonError(422, "invalid", "Invalid directory export response.", id);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="employees-authorized.csv"',
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
