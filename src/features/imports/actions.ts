"use server";

import Papa from "papaparse";
import { getTranslations } from "next-intl/server";
import { importCompanyIndex, resolveImportCompany } from "./company-link";
import { z } from "zod";
import { missingStageFields, resolveDealPlace } from "./deal-stage";
import { getLeadSources, getLeadStatuses, getPipelines } from "@/features/crm/lookups";
import { ActionError, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import {
  importEntities,
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  mapAndValidateRow,
  type ImportWording,
  phoneTail,
  suggestMapping,
  type ImportEntity,
} from "@/lib/import";
import { loadRecordLayout } from "@/features/customization/record-layout-read";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { importedLeadPlace, importLayoutErrors } from "./layout-rules";
import { canUseImport, recheckStagedImport } from "./safety";
import { createClient } from "@/lib/supabase/server";

async function loadActiveImportIndex(
  supabase: Awaited<ReturnType<typeof createClient>>,
  org: string,
  table: "companies" | "contacts",
  column: "name" | "email",
) {
  const rows: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  const pageSize = 500;
  let total: number | null = null;
  do {
    const { data, error, count } = await supabase
      .from(table)
      .select("id," + column, total === null ? { count: "exact" } : undefined)
      .eq("organization_id", org)
      .is("deleted_at", null)
      .is("archived_at", null)
      .order("id")
      .range(rows.length, rows.length + pageSize - 1);
    if (error || !data) return null;
    if (total === null) {
      if (count === null || count > 50000) return null;
      total = count;
    }
    if (data.length === 0 && rows.length < total) return null;
    for (const row of data as unknown as { id: string; name?: string; email?: string | null }[]) {
      if (seen.has(row.id)) return null;
      seen.add(row.id);
      rows.push({ id: row.id, name: row[column] ?? "" });
    }
    if (rows.length > total) return null;
  } while (rows.length < total);
  // Verify current size again; partial or shifting pages must not silently select a company.
  const final = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("organization_id", org)
    .is("deleted_at", null)
    .is("archived_at", null);
  if (final.error || final.count !== total) return null;
  return importCompanyIndex(rows);
}

/** Checks one record against the workspace's form rules, with the rules read once per import. */
/** Field names and row problems in the reader's language. */
async function importWording(entity: ImportEntity): Promise<ImportWording> {
  const t = await getTranslations("imports");
  return {
    // A product and a company are both named by "name", each with its own label.
    label: (field) => t(`fields.${entity}_${field.key}` as "fields.lead_email"),
    problem: (kind, label) => t(`problem.${kind}`, { field: label }),
  };
}

async function layoutChecker(ctx: WorkspaceContext, entity: ImportEntity) {
  const [layout, t, wording] = await Promise.all([
    loadRecordLayout(ctx.organization.id, entity),
    getTranslations("recordLayouts"),
    importWording(entity),
  ]);
  return (record: Record<string, unknown>) =>
    importLayoutErrors(
      layout,
      entity,
      record,
      (field) => fieldAccess(ctx, entity, field) === "edit",
      {
        required: t("error.required"),
        min: (limit) => t("error.min", { limit }),
        max: (limit) => t("error.max", { limit }),
        short: (limit) => t("error.short", { limit }),
        long: (limit) => t("error.long", { limit }),
      },
      wording.label,
    );
}

const MAX_BYTES = 5 * 1024 * 1024;
const entitySchema = z.enum(importEntities);
type Db = Awaited<ReturnType<typeof createClient>>;
const MAX_DUPLICATE_CHECK = 50_000;
/** Two deals look alike when they share a name and a company. */
const dealKey = (row: Record<string, unknown>) =>
  String(row.name).trim().toLowerCase() + "|" + String(row.company_id ?? "");

/** Reads existing records page by page, because one request returns at most the server's row limit. */
async function readExisting(db: Db, table: string, columns: string, org: string) {
  const rows: Record<string, unknown>[] = [];
  for (let after = ""; rows.length < MAX_DUPLICATE_CHECK;) {
    let query = db
      .from(table)
      .select("id," + columns)
      .eq("organization_id", org)
      .order("id")
      .limit(1000);
    query = query.is("deleted_at", null);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error || !data)
      throw new ActionError("Existing records could not be checked for duplicates. Try again.", "duplicate_check");
    const page = data as unknown as Record<string, unknown>[];
    if (!page.length) break;
    rows.push(...page);
    after = String(page.at(-1)!.id);
  }
  return rows;
}

/** Where each imported deal goes and who it belongs to, checked the same way in the preview and in the import. */
async function dealResolver(db: Db, org: string, rows: Record<string, unknown>[]) {
  const uses = (key: string) => rows.some((row) => String(row[key] ?? "").trim());
  const [pipelines, companies, contacts, t] = await Promise.all([
    getPipelines(org),
    uses("company") ? loadActiveImportIndex(db, org, "companies", "name") : null,
    uses("contact_email") ? loadActiveImportIndex(db, org, "contacts", "email") : null,
    getTranslations("imports"),
  ]);
  return (data: Record<string, unknown>) => {
    const place = resolveDealPlace(pipelines, data.pipeline, data.stage);
    const company = resolveImportCompany(data.company, companies);
    const contact = resolveImportCompany(data.contact_email, contacts);
    const errors = [
      ...(place.ok ? [] : [t(place.reason === "pipeline" ? "dealPipeline" : "dealStage")]),
      ...(company.ok ? [] : [t("dealCompany")]),
      ...(contact.ok ? [] : [t("dealContact")]),
      ...(place.ok && missingStageFields(place.required, data).length ? [t("dealStageNeeds")] : []),
    ];
    if (!place.ok || !company.ok || !contact.ok || errors.length) return { errors, record: null };
    return {
      errors,
      record: {
        name: data.name,
        value: data.value ?? 0,
        probability: data.probability ?? null,
        expected_close_date: data.expected_close_date ?? null,
        description: data.description ?? null,
        pipeline_id: place.pipeline_id,
        stage_id: place.stage_id,
        company_id: company.id,
        contact_id: contact.id,
      },
    };
  };
}

async function parseFile(
  file: File,
): Promise<{ headers: string[]; rows: Record<string, unknown>[]; kind: "csv" | "xlsx" }> {
  const t = await getTranslations("imports");
  if (file.size > MAX_BYTES) throw new ActionError(t("file.size"), "too_large");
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
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new ActionError(t("file.xlsx"), "invalid_file");
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new ActionError(t("file.sheet"), "invalid_file");
    const headers: string[] = [];
    sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
      headers[col - 1] = String(cell.text ?? "").trim();
    });
    const rows: Record<string, unknown>[] = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const record: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        if (!h) return;
        const cell = row.getCell(i + 1);
        const result =
          cell.value && typeof cell.value === "object" && "result" in cell.value ? cell.value.result : cell.value;
        record[h] = result instanceof Date ? result.toISOString().slice(0, 10) : cell.text;
      });
      if (Object.values(record).some((v) => String(v ?? "").trim())) rows.push(record);
    });
    return { headers: headers.filter(Boolean), rows, kind: "xlsx" };
  }
  throw new ActionError(t("file.kind"), "invalid_file");
}

/** Step 1 — read headers and suggest a column mapping. */
export async function previewImport(form: FormData) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const entity = entitySchema.parse(form.get("entity"));
    if (!canUseImport(ctx, entity, true)) throw new ActionError("You do not have permission to import.", "forbidden");
    const file = form.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose a file to import.", "missing");
    const t = await getTranslations("imports");
    const { headers, rows } = await parseFile(file);
    if (headers.length === 0) throw new ActionError(t("file.header"), "invalid_file");
    if (rows.length > MAX_IMPORT_ROWS) throw new ActionError(t("file.rows", { limit: MAX_IMPORT_ROWS }), "too_many");
    const wording = await importWording(entity);
    return {
      headers,
      total: rows.length,
      sample: rows.slice(0, 5).map((r) => Object.fromEntries(headers.map((h) => [h, String(r[h] ?? "")]))),
      mapping: suggestMapping(entity, headers),
      fields: IMPORT_FIELDS[entity].map((field) => ({ ...field, label: wording.label(field) })),
    };
  });
}

/** Step 2 — validate every row, detect duplicates and store a validated import job. */
export async function validateImport(form: FormData) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const entity = entitySchema.parse(form.get("entity")) as ImportEntity;
    if (!canUseImport(ctx, entity, true)) throw new ActionError("You do not have permission to import.", "forbidden");
    const file = form.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose a file to import.", "missing");
    const mapping = z.record(z.string(), z.string()).parse(JSON.parse(String(form.get("mapping") ?? "{}")));
    const { headers, rows, kind } = await parseFile(file);
    const available = new Set(headers);
    const allowed = new Set(IMPORT_FIELDS[entity].map((f) => f.key));
    for (const [k, v] of Object.entries(mapping)) if (!available.has(k) || !allowed.has(v)) delete mapping[k];
    if (new Set(Object.values(mapping)).size !== Object.keys(mapping).length)
      throw new ActionError("Map each CRM field once.", "mapping");
    const required = IMPORT_FIELDS[entity].filter((f) => f.required).map((f) => f.key);
    const mapped = new Set(Object.values(mapping));
    if (required.some((r) => !mapped.has(r)))
      throw new ActionError("Map every required field before continuing.", "mapping");

    if (rows.length > MAX_IMPORT_ROWS)
      throw new ActionError(`Imports are limited to ${MAX_IMPORT_ROWS} rows.`, "too_many");
    const supabase = await createClient();

    // Existing records for duplicate detection (leads/contacts by email & phone; companies by name; products by SKU)
    const emails = new Set<string>();
    const phones = new Set<string>();
    const names = new Set<string>();
    if (entity === "lead" || entity === "contact") {
      for (const table of ["leads", "contacts"] as const) {
        for (const r of await readExisting(supabase, table, "email_normalized,phone_normalized", ctx.organization.id)) {
          if (r.email_normalized) emails.add(String(r.email_normalized));
          const tail = phoneTail(r.phone_normalized);
          if (tail) phones.add(tail);
        }
      }
    } else if (entity === "company") {
      for (const r of await readExisting(supabase, "companies", "name", ctx.organization.id))
        names.add(String(r.name).toLowerCase());
    } else if (entity === "deal") {
      for (const r of await readExisting(supabase, "deals", "name,company_id", ctx.organization.id))
        names.add(dealKey(r));
    } else {
      for (const r of await readExisting(supabase, "products", "sku", ctx.organization.id))
        if (r.sku) names.add(String(r.sku).toLowerCase());
    }

    const previewCompanyIndex =
      entity === "contact" && mapped.has("company")
        ? await loadActiveImportIndex(supabase, ctx.organization.id, "companies", "name")
        : null;
    const companyMessage = (await getTranslations("companyArchive"))("importUnavailable");
    const seenInFile = new Set<string>();
    const wording = await importWording(entity);
    const checked = rows.map((raw) => mapAndValidateRow(entity, raw, mapping, wording));
    const resolveDeal =
      entity === "deal"
        ? await dealResolver(
            supabase,
            ctx.organization.id,
            checked.map(({ data }) => data),
          )
        : null;
    const checkLayout = await layoutChecker(ctx, entity);
    const [leadStatuses, leadSources] =
      entity === "lead"
        ? await Promise.all([getLeadStatuses(ctx.organization.id), getLeadSources(ctx.organization.id)])
        : [[], []];
    const results = checked.map(({ data, errors }, i) => {
      const deal = resolveDeal?.(data);
      if (deal) errors.push(...deal.errors);
      const company = entity === "contact" ? resolveImportCompany(data.company, previewCompanyIndex) : null;
      if (company && !company.ok) errors.push(companyMessage);
      if (!errors.length)
        errors.push(
          ...checkLayout(
            deal?.record ?? {
              ...data,
              ...(company?.ok ? { company_id: company.id } : {}),
              ...(entity === "lead" ? importedLeadPlace(data, leadStatuses, leadSources, kind) : {}),
            },
          ),
        );
      let status: "valid" | "invalid" | "duplicate" = errors.length ? "invalid" : "valid";
      if (status === "valid") {
        const keys =
          entity === "lead" || entity === "contact"
            ? [
                data.email ? `e:${data.email}` : null,
                phoneTail(data.phone) ? `p:${phoneTail(data.phone)}` : null,
              ].filter(Boolean)
            : [
                deal?.record
                  ? `n:${dealKey(deal.record)}`
                  : entity === "company"
                    ? `n:${String(data.name).toLowerCase()}`
                    : data.sku
                      ? `n:${String(data.sku).toLowerCase()}`
                      : null,
              ].filter(Boolean);
        const existing =
          (data.email && emails.has(String(data.email))) ||
          (phoneTail(data.phone) && phones.has(phoneTail(data.phone)!)) ||
          (deal?.record && names.has(dealKey(deal.record))) ||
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
      .select("id, entity, file_kind, status")
      .eq("organization_id", ctx.organization.id)
      .eq("id", z.string().uuid().parse(jobId))
      .maybeSingle();
    if (!jobRow) throw new ActionError("Import not found.", "not_found");
    const job = jobRow;
    const entity = entitySchema.parse(job.entity);
    if (!canUseImport(ctx, entity, true)) throw new ActionError("You do not have permission to import.", "forbidden");

    const statuses = retryFailedOnly
      ? ["failed"]
      : includeDuplicates
        ? ["valid", "duplicate", "failed"]
        : ["valid", "failed"];
    const canRun = retryFailedOnly ? job.status === "completed_with_errors" : job.status === "validated";
    if (!canRun) throw new ActionError("This import is not ready to run.", "invalid_state");
    const rows: { id: string; data: unknown }[] = [];
    const batchSize = 200;
    for (let offset = 0; offset < MAX_IMPORT_ROWS; offset += batchSize) {
      const page = unwrap(
        await supabase
          .from("import_rows")
          .select("id, data")
          .eq("job_id", job.id)
          .eq("organization_id", ctx.organization.id)
          .in("status", statuses)
          .order("row_number")
          .range(offset, offset + batchSize - 1),
        "readImportRows",
      );
      rows.push(...(page ?? []));
      if ((page?.length ?? 0) < batchSize) break;
    }
    // Claim once before inserting CRM records; concurrent clicks cannot both run a job.
    const claim = unwrap(
      await supabase
        .from("import_jobs")
        .update({ status: "importing" })
        .eq("organization_id", ctx.organization.id)
        .eq("id", job.id)
        .eq("status", job.status)
        .select("id")
        .maybeSingle(),
      "claimImport",
    );
    if (!claim) throw new ActionError("This import is already running or unavailable.", "invalid_state");

    const [statusList, sourceList] =
      entity === "lead"
        ? await Promise.all([getLeadStatuses(ctx.organization.id), getLeadSources(ctx.organization.id)])
        : [[], []];
    const checkLayout = await layoutChecker(ctx, entity);
    const companyIds =
      entity === "contact" &&
      rows.some(
        (row) =>
          row.data && typeof row.data === "object" && "company" in row.data && String(row.data.company ?? "").trim(),
      )
        ? await loadActiveImportIndex(supabase, ctx.organization.id, "companies", "name")
        : null;
    const companyMessage = (await getTranslations("companyArchive"))("importUnavailable");
    const resolveDeal =
      entity === "deal"
        ? await dealResolver(
            supabase,
            ctx.organization.id,
            rows.map((row) => (row.data ?? {}) as Record<string, unknown>),
          )
        : null;

    const toRecord = (d: Record<string, unknown>): Record<string, unknown> => {
      const base = { organization_id: ctx.organization.id, owner_id: ctx.userId };
      if (entity === "lead") {
        const { status: _s, source: _src, ...rest } = d;
        return {
          ...base,
          ...rest,
          ...importedLeadPlace(d, statusList, sourceList, job.file_kind),
          currency: ctx.organization.currency,
        };
      }
      if (resolveDeal) {
        const { record, errors } = resolveDeal(d);
        if (!record) throw new ActionError(errors[0] ?? "Invalid row values", "invalid_deal");
        return { ...base, ...record, currency: ctx.organization.currency };
      }
      if (entity === "contact") {
        const { company, ...rest } = d;
        const linked = resolveImportCompany(company, companyIds);
        if (!linked.ok) throw new ActionError(companyMessage, "invalid_company_link");
        return {
          ...base,
          ...rest,
          company_id: linked.id,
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
    const table = { lead: "leads", contact: "contacts", company: "companies", product: "products", deal: "deals" }[
      entity
    ];

    let imported = 0;
    let failed = 0;
    const insertOne = async (row: { id: string; data: Record<string, unknown> }) => {
      const { data: created, error } = await supabase.from(table).insert(toRecord(row.data)).select("id").single();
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
    const all: { id: string; data: Record<string, unknown> }[] = [];
    for (const row of rows) {
      const data = recheckStagedImport(entity, row.data);
      const validCompany = entity !== "contact" || (data && resolveImportCompany(data.company, companyIds).ok);
      const dealErrors = data && resolveDeal ? resolveDeal(data).errors : [];
      // The rules may have changed since the file was checked.
      const layoutErrors = data && validCompany && !dealErrors.length ? checkLayout(toRecord(data)) : [];
      if (data && validCompany && !dealErrors.length && !layoutErrors.length) all.push({ id: row.id, data });
      else {
        failed++;
        unwrap(
          await supabase
            .from("import_rows")
            .update({
              status: "failed",
              errors: layoutErrors.length
                ? layoutErrors
                : dealErrors.length
                  ? dealErrors
                  : [data && !validCompany ? companyMessage : "Invalid row values"],
            })
            .eq("organization_id", ctx.organization.id)
            .eq("job_id", job.id)
            .eq("id", row.id),
          "invalidStagedImport",
        );
      }
    }
    for (let i = 0; i < all.length; i += 100) {
      const batch = all.slice(i, i + 100);
      // Fast path: insert the batch in one statement; on failure fall back to row-by-row to isolate bad rows.
      const { data: created, error } = await supabase
        .from(table)
        .insert(batch.map((r) => toRecord(r.data)))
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
