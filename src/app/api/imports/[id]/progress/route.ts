import { NextResponse } from "next/server";
import { z } from "zod";
import { canUseImport } from "@/features/imports/safety";
import { importEntities } from "@/lib/import";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

const headers = { "cache-control": "private, no-store" };

/** Row counts for a running import. Row security limits this to the person who started it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const unavailable = () => NextResponse.json({ error: "Not found" }, { status: 404, headers });
  if (!z.uuid().safeParse(id).success) return unavailable();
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
  const count = async (status: string) =>
    supabase
      .from("import_rows")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organization.id)
      .eq("job_id", id)
      .eq("status", status);
  const [imported, failed] = await Promise.all([count("imported"), count("failed")]);
  if (imported.error || failed.error) return unavailable();
  return NextResponse.json({ imported: imported.count ?? 0, failed: failed.count ?? 0 }, { headers });
}
