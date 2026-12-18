"use server";

import Papa from "papaparse";
import { z } from "zod";
import { getLeadSources, getLeadStatuses } from "@/features/crm/lookups";
import { ActionError, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import {
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  mapAndValidateRow,
  phoneTail,
  suggestMapping,
  type ImportEntity,
} from "@/lib/import";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const MAX_BYTES = 5 * 1024 * 1024;
const entitySchema = z.enum(["lead", "contact", "company", "product"]);

async function parseFile(
  file: File,
): Promise<{ headers: string[]; rows: Record<string, unknown>[]; kind: "csv" | "xlsx" }> {
  if (file.size > MAX_BYTES) throw new ActionError("Files must be 5 MB or smaller.", "too_large");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text.replace(/^﻿/, ""), {
      header: true,
      skipEmptyLines: "greedy",
    });
    const headers = (parsed.meta.fields ?? []).filter(Boolean);
    return { headers, rows: parsed.data, kind: "csv" };
  }
  if (name.endsWith(".xlsx")) {
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b)
      throw new ActionError("This is not a valid .xlsx file.", "invalid_file");
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new ActionError("The workbook has no sheets.", "invalid_file");
    const headers: string[] = [];
    sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
      headers[col - 1] = String(cell.text ?? "").trim();
    });
    const rows: Record<string, unknown>[] = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const record: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        if (h) record[h] = row.getCell(i + 1).text;
      });
      if (Object.values(record).some((v) => String(v ?? "").trim())) rows.push(record);
    });
    return { headers: headers.filter(Boolean), rows, kind: "xlsx" };
  }
  throw new ActionError("Upload a .csv or .xlsx file.", "invalid_file");
}

/** Step 1 — read headers and suggest a column mapping. */
export async function previewImport(form: FormData) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const entity = entitySchema.parse(form.get("entity"));
    if (!canWrite(ctx, `${entity}s.import`))
      throw new ActionError("You do not have permission to import.", "forbidden");
    const file = form.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose a file to import.", "missing");
    const { headers, rows } = await parseFile(file);
    if (headers.length === 0) throw new ActionError("The file has no header row.", "invalid_file");
    if (rows.length > MAX_IMPORT_ROWS)
      throw new ActionError(`Imports are limited to ${MAX_IMPORT_ROWS} rows.`, "too_many");
    return {
      headers,
      total: rows.length,
      sample: rows.slice(0, 5).map((r) => Object.fromEntries(headers.map((h) => [h, String(r[h] ?? "")]))),
      mapping: suggestMapping(entity, headers),
      fields: IMPORT_FIELDS[entity],
    };
  });
}

/** Step 2 — validate every row, detect duplicates and store a validated import job. */
export async function validateImport(form: FormData) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const entity = entitySchema.parse(form.get("entity")) as ImportEntity;
    if (!canWrite(ctx, `${entity}s.import`))
      throw new ActionError("You do not have permission to import.", "forbidden");
    const file = form.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose a file to import.", "missing");
    const mapping = z.record(z.string(), z.string()).parse(JSON.parse(String(form.get("mapping") ?? "{}")));
    const allowed = new Set(IMPORT_FIELDS[entity].map((f) => f.key));
    for (const [k, v] of Object.entries(mapping)) if (v && !allowed.has(v)) delete mapping[k];
    const required = IMPORT_FIELDS[entity].filter((f) => f.required).map((f) => f.key);
    const mapped = new Set(Object.values(mapping));
    if (required.some((r) => !mapped.has(r)))
      throw new ActionError("Map every required field before continuing.", "mapping");

    const { rows, kind } = await parseFile(file);
    if (rows.length > MAX_IMPORT_ROWS)
      throw new ActionError(`Imports are limited to ${MAX_IMPORT_ROWS} rows.`, "too_many");
    const supabase = await createClient();

    // Existing records for duplicate detection (leads/contacts by email & phone; companies by name; products by SKU)
    const emails = new Set<string>();
    const phones = new Set<string>();
    const names = new Set<string>();
    if (entity === "lead" || entity === "contact") {
      for (const table of ["leads", "contacts"] as const) {
        const { data } = await supabase
          .from(table)
          .select("email_normalized, phone_normalized")
          .eq("organization_id", ctx.organization.id)
          .is("deleted_at", null)
          .limit(50000);
        for (const r of data ?? []) {
          if (r.email_normalized) emails.add(r.email_normalized);
          const tail = phoneTail(r.phone_normalized);
          if (tail) phones.add(tail);
        }
      }
    } else if (entity === "company") {
      const { data } = await supabase
        .from("companies")
        .select("name")
        .eq("organization_id", ctx.organization.id)
        .is("deleted_at", null)
        .limit(50000);
      for (const r of data ?? []) names.add(String(r.name).toLowerCase());
    } else {
      const { data } = await supabase
        .from("products")
        .select("sku")
        .eq("organization_id", ctx.organization.id)
        .not("sku", "is", null)
        .limit(50000);
      for (const r of data ?? []) names.add(String(r.sku).toLowerCase());
    }

    const seenInFile = new Set<string>();
    const results = rows.map((raw, i) => {
      const { data, errors } = mapAndValidateRow(entity, raw, mapping);
      let status: "valid" | "invalid" | "duplicate" = errors.length ? "invalid" : "valid";
      if (status === "valid") {
        const keys =
          entity === "lead" || entity === "contact"
            ? [
                data.email ? `e:${data.email}` : null,
                phoneTail(data.phone) ? `p:${phoneTail(data.phone)}` : null,
              ].filter(Boolean)
            : [
                entity === "company"
                  ? `n:${String(data.name).toLowerCase()}`
                  : data.sku
                    ? `n:${String(data.sku).toLowerCase()}`
                    : null,
              ].filter(Boolean);
        const existing =
          (data.email && emails.has(String(data.email))) ||
          (phoneTail(data.phone) && phones.has(phoneTail(data.phone)!)) ||
          (entity === "company" && names.has(String(data.name).toLowerCase())) ||
          (entity === "product" && data.sku && names.has(String(data.sku).toLowerCase()));
        if (existing || keys.some((k) => seenInFile.has(k as string))) status = "duplicate";
        keys.forEach((k) => seenInFile.add(k as string));
      }
      return { row_number: i + 2, data, errors, status };
    });

    const counts = {
      total_rows: results.length,
      valid_rows: results.filter((r) => r.status === "valid").length,
      invalid_rows: results.filter((r) => r.status === "invalid").length,
      duplicate_rows: results.filter((r) => r.status === "duplicate").length,
    };
    const job = unwrap(
      await supabase
        .from("import_jobs")
        .insert({
          organization_id: ctx.organization.id,
          entity,
          file_name: file.name.slice(0, 200),
          file_kind: kind,
          mapping,
          status: "validated",
          created_by: ctx.userId,
          ...counts,
        })
        .select("id")
        .single(),
      "createImportJob",
    );
    for (let i = 0; i < results.length; i += 500) {
      unwrap(
        await supabase.from("import_rows").insert(
          results.slice(i, i + 500).map((r) => ({
            organization_id: ctx.organization.id,
            job_id: job.id,
            row_number: r.row_number,
            data: r.data,
            status: r.status,
            errors: r.errors,
          })),
        ),
        "insertImportRows",
      );
    }
    return { jobId: job.id as string, ...counts, preview: results.slice(0, 25) };
  });
}

/** Step 3 — import valid rows (and optionally duplicates). Safe to re-run for failed rows. */
export async function runImport(jobId: string, includeDuplicates: boolean, retryFailedOnly = false) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (ctx.accessLevel !== "write") throw new ActionError("This workspace is read-only.", "read_only");
    const supabase = await createClient();
    const { data: jobRow } = await supabase
      .from("import_jobs")
      .select("*")
      .eq("id", z.string().uuid().parse(jobId))
      .maybeSingle();
    if (!jobRow) throw new ActionError("Import not found.", "not_found");
    const job = jobRow as { id: string; entity: string; file_kind: string };
    const entity = job.entity as ImportEntity;
    if (!canWrite(ctx, `${entity}s.import`))
      throw new ActionError("You do not have permission to import.", "forbidden");

    const statuses = retryFailedOnly
      ? ["failed"]
      : includeDuplicates
        ? ["valid", "duplicate", "failed"]
        : ["valid", "failed"];
    const { data: rows } = await supabase
      .from("import_rows")
      .select("id, data")
      .eq("job_id", job.id)
      .in("status", statuses)
      .order("row_number")
      .limit(MAX_IMPORT_ROWS);
    unwrap(await supabase.from("import_jobs").update({ status: "importing" }).eq("id", job.id));

    const [statusList, sourceList] =
      entity === "lead"
        ? await Promise.all([getLeadStatuses(ctx.organization.id), getLeadSources(ctx.organization.id)])
        : [[], []];
    const defaultStatus = statusList.find((s) => s.is_default)?.id;
    const importSource = sourceList.find(
      (s) => s.key === (job.file_kind === "xlsx" ? "excel_import" : "csv_import"),
    )?.id;
    const companyIds = new Map<string, string>();
    if (entity === "contact") {
      const { data: companies } = await supabase
        .from("companies")
        .select("id, name")
        .eq("organization_id", ctx.organization.id)
        .is("deleted_at", null)
        .limit(50000);
      for (const c of companies ?? []) companyIds.set(String(c.name).toLowerCase(), c.id);
    }

    const toRecord = (d: Record<string, unknown>): Record<string, unknown> => {
      const base = { organization_id: ctx.organization.id, owner_id: ctx.userId };
      if (entity === "lead") {
        const status = statusList.find(
          (s) =>
            s.category !== "converted" && [s.name.toLowerCase(), s.key].includes(String(d.status ?? "").toLowerCase()),
        );
        const source = sourceList.find((s) =>
          [s.name.toLowerCase(), s.key].includes(String(d.source ?? "").toLowerCase()),
        );
        const { status: _s, source: _src, ...rest } = d;
        return {
          ...base,
          ...rest,
          status_id: status?.id ?? defaultStatus,
          source_id: source?.id ?? importSource,
          currency: ctx.organization.currency,
        };
      }
      if (entity === "contact") {
        const { company, ...rest } = d;
        return {
          ...base,
          ...rest,
          company_id: company ? (companyIds.get(String(company).toLowerCase()) ?? null) : null,
        };
      }
      if (entity === "product") {
        const type = String(d.item_type ?? "").toLowerCase() === "service" ? "service" : "product";
        return {
          organization_id: ctx.organization.id,
          ...d,
          item_type: type,
          currency: ctx.organization.currency,
          unit: d.unit ?? "unit",
          tax_rate: d.tax_rate ?? 5,
        };
      }
      return { ...base, ...d };
    };
    const table = { lead: "leads", contact: "contacts", company: "companies", product: "products" }[entity];

    let imported = 0;
    let failed = 0;
    const insertOne = async (row: { id: string; data: unknown }) => {
      const { data: created, error } = await supabase
        .from(table)
        .insert(toRecord(row.data as Record<string, unknown>))
        .select("id")
        .single();
      if (error || !created) {
        failed++;
        await supabase
          .from("import_rows")
          .update({
            status: "failed",
            errors: [
              error?.code === "23505"
                ? "Duplicate unique value"
                : error?.code === "42501"
                  ? "Not permitted"
                  : "Could not be imported",
            ],
          })
          .eq("id", row.id);
      } else {
        imported++;
        await supabase
          .from("import_rows")
          .update({ status: "imported", record_id: created.id, errors: [] })
          .eq("id", row.id);
      }
    };
    const all = rows ?? [];
    for (let i = 0; i < all.length; i += 100) {
      const batch = all.slice(i, i + 100);
      // Fast path: insert the batch in one statement; on failure fall back to row-by-row to isolate bad rows.
      const { data: created, error } = await supabase
        .from(table)
        .insert(batch.map((r) => toRecord(r.data as Record<string, unknown>)))
        .select("id");
      if (!error && created && created.length === batch.length) {
        imported += batch.length;
        await Promise.all(
          batch.map((r, j) =>
            supabase
              .from("import_rows")
              .update({ status: "imported", record_id: created[j]!.id, errors: [] })
              .eq("id", r.id),
          ),
        );
      } else {
        for (const row of batch) await insertOne(row);
      }
    }
    if (!includeDuplicates && !retryFailedOnly)
      await supabase.from("import_rows").update({ status: "skipped" }).eq("job_id", job.id).eq("status", "duplicate");
    const { count: totalImported } = await supabase
      .from("import_rows")
      .select("id", { count: "exact", head: true })
      .eq("job_id", job.id)
      .eq("status", "imported");
    const { count: totalFailed } = await supabase
      .from("import_rows")
      .select("id", { count: "exact", head: true })
      .eq("job_id", job.id)
      .eq("status", "failed");
    unwrap(
      await supabase
        .from("import_jobs")
        .update({
          status: (totalFailed ?? 0) > 0 ? "completed_with_errors" : "completed",
          imported_rows: totalImported ?? imported,
          failed_rows: totalFailed ?? failed,
          completed_at: new Date().toISOString(),
        })
        .eq("id", job.id),
    );
    return { imported, failed };
  });
}
