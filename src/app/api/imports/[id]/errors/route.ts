import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { canUseImport } from "@/features/imports/safety";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { toCsv } from "@/lib/csv";
import { importEntities, MAX_IMPORT_ROWS } from "@/lib/import";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const unavailable = () =>
    NextResponse.json({ error: "Not found" }, { status: 404, headers: { "cache-control": "private, no-store" } });
  if (!z.string().uuid().safeParse(id).success) return unavailable();
  const workspace = await resolveWorkspace();
  if (!workspace.ok) return unavailable();
  const { ctx } = workspace;
  const supabase = await createClient();
  const { data: job } = await supabase
    .from("import_jobs")
    .select("id,entity")
    .eq("organization_id", ctx.organization.id)
    .eq("id", id)
    .maybeSingle();
  const entity = z.enum(importEntities).safeParse(job?.entity);
  if (!entity.success || !canUseImport(ctx, entity.data, false)) return unavailable();
  // This address has no language in its path, so the page passes the one in use.
  const locale = new URL(request.url).searchParams.get("locale") === "ar" ? "ar" : "en";
  const t = await getTranslations({ locale, namespace: "imports" });
  const checks = ["invalid", "failed", "skipped", "duplicate"] as const;
  const labels = {
    invalid: t("invalid"),
    failed: t("historyFailed"),
    skipped: t("diagnosticSkipped"),
    duplicate: t("duplicate"),
  };
  const reasons = {
    invalid: t("diagnosticInvalid"),
    failed: t("diagnosticFailed"),
    skipped: t("diagnosticDuplicate"),
    duplicate: t("diagnosticDuplicate"),
  };
  const report: Record<string, unknown>[] = [];
  const pageSize = 200;
  for (let offset = 0; offset < MAX_IMPORT_ROWS; offset += pageSize) {
    const { data, error } = await supabase
      .from("import_rows")
      .select("row_number,status")
      .eq("organization_id", ctx.organization.id)
      .eq("job_id", id)
      .in("status", checks)
      .order("row_number")
      .range(offset, offset + pageSize - 1);
    if (error) return unavailable();
    for (const row of data ?? []) {
      const result = checks.find((value) => value === row.status);
      if (result) report.push({ row_number: row.row_number, status: labels[result], reason: reasons[result] });
    }
    if ((data?.length ?? 0) < pageSize) break;
  }
  const csv = toCsv(
    [
      { key: "row_number", label: t("diagnosticRow") },
      { key: "status", label: t("diagnosticStatus") },
      { key: "reason", label: t("diagnosticReason") },
    ],
    report,
  );
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="import-errors-${id.slice(0, 8)}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
