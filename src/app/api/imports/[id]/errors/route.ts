import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";

/** CSV report of rows that were invalid, skipped or failed during an import (RLS-scoped). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const { data: job } = await supabase.from("import_jobs").select("id, file_name").eq("id", id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: rows } = await supabase
    .from("import_rows")
    .select("row_number, status, errors, data")
    .eq("job_id", id)
    .in("status", ["invalid", "failed", "skipped", "duplicate"])
    .order("row_number");
  const csv = toCsv(
    [
      { key: "row_number", label: "Row" },
      { key: "status", label: "Status" },
      { key: "errors", label: "Errors" },
      { key: "data", label: "Data" },
    ],
    (rows ?? []).map((r) => ({ ...r, errors: (r.errors as string[]).join("; ") })),
  );
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="import-errors-${id.slice(0, 8)}.csv"`,
    },
  });
}
