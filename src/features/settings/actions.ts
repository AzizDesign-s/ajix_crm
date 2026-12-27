"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatOptions } from "@/lib/format-preferences";
import { PIPELINE_TEMPLATES, STAGE_COLORS } from "./pipeline-model";
import { customFieldSchema, organizationProfileSchema, organizationSettingsSchema } from "@/lib/validation/schemas";

async function requireSettings() {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "settings.manage"))
    throw new ActionError("You do not have permission to change settings.", "forbidden");
  return ctx;
}

export async function saveOrganizationProfile(input: Record<string, unknown>) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const data = parseInput(organizationProfileSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.from("organizations").update(data).eq("id", ctx.organization.id).select("id").single(),
      "saveOrgProfile",
    );
    return undefined;
  }, "Settings saved");
}

export async function saveOrganizationSettings(input: unknown) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const data = parseInput(organizationSettingsSchema, input);
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("workspace_save_configuration_with_schedule", {
        p_org: ctx.organization.id,
        p_fiscal_month: data.fiscal_year_start_month,
        p_date_format: data.date_format,
        p_vat_enabled: data.vat_enabled,
        p_default_rate: data.default_rate,
        p_tax_label: data.tax_label,
        p_approval_required: data.approval_required,
        p_validity_days: data.validity_days,
        p_prefix: data.prefix,
        p_default_terms: data.default_terms ?? "",
        p_business_start: data.business_start,
        p_business_end: data.business_end,
        p_business_days: data.business_days,
      }),
      "saveOrgSettings",
    );
    return undefined;
  }, "Settings saved");
}

export async function saveDisplayFormats(input: unknown) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const data = parseInput(
      z.strictObject({
        date: z.enum(formatOptions.date),
        time: z.enum(formatOptions.time),
        number: z.enum(formatOptions.number),
      }),
      input,
    );
    const { error } = await (
      await createClient()
    ).rpc("workspace_save_display_formats", {
      p_org: ctx.organization.id,
      p_date: data.date,
      p_time: data.time,
      p_number: data.number,
    });
    if (error) unwrap({ data: null, error }, "saveDisplayFormats");
    revalidatePath("/[locale]/app", "layout");
    return undefined;
  }, "Settings saved");
}

export async function uploadLogo(form: FormData) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose an image.", "missing");
    if (file.size > 2 * 1024 * 1024) throw new ActionError("Logos must be 2 MB or smaller.", "too_large");
    const types: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
    const ext = types[file.type];
    if (!ext) throw new ActionError("Use a PNG, JPG or WebP image.", "invalid_file");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const magic = ext === "png" ? bytes[0] === 0x89 : ext === "jpg" ? bytes[0] === 0xff : bytes[0] === 0x52;
    if (!magic) throw new ActionError("The file is not a valid image.", "invalid_file");
    const supabase = await createClient();
    const path = `${ctx.organization.id}/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("org-branding")
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (error) throw new ActionError("Upload failed. Check that the org-branding bucket exists.", "storage");
    unwrap(
      await supabase
        .from("organizations")
        .update({ branding: { ...(ctx.organization.branding ?? {}), logo_path: path } })
        .eq("id", ctx.organization.id)
        .select("id")
        .single(),
      "saveLogo",
    );
    return undefined;
  }, "Logo updated");
}

export async function setModuleActive(moduleKey: string, active: boolean) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("set_module_activation", {
        p_org: ctx.organization.id,
        p_module: z
          .string()
          .regex(/^[a-z_]+$/)
          .parse(moduleKey),
        p_active: active,
      }),
      "setModule",
    );
    return undefined;
  }, "Module updated");
}

/* ------------------------------- Pipelines -------------------------------- */

export async function createPipeline(name: string, template?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    const id = unwrap(
      template
        ? await supabase.rpc("workspace_create_pipeline_from_template", {
            p_org: ctx.organization.id,
            p_name: z.string().trim().min(1).max(80).parse(name),
            p_template: z.enum(PIPELINE_TEMPLATES).parse(template),
          })
        : await supabase.rpc("workspace_create_pipeline", {
            p_org: ctx.organization.id,
            p_name: z.string().trim().min(1).max(80).parse(name),
          }),
      "createPipeline",
    );
    return { id: id as string };
  }, "Pipeline created");
}

export async function setDefaultPipeline(pipelineId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("workspace_set_default_pipeline", {
        p_org: ctx.organization.id,
        p_pipeline: z.string().uuid().parse(pipelineId),
      }),
      "setDefault",
    );
  });
}

export async function renamePipeline(pipelineId: string, name: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    const result = await supabase.rpc("workspace_rename_pipeline", {
      p_org: ctx.organization.id,
      p_pipeline: z.string().uuid().parse(pipelineId),
      p_name: z.string().trim().min(1).max(80).parse(name),
    });
    if (result.error?.code === "23505") throw new ActionError("Another pipeline already uses this name.", "duplicate");
    unwrap(result, "renamePipeline");
    return undefined;
  });
}

export async function setPipelineArchived(pipelineId: string, archived: boolean) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("workspace_set_pipeline_archived", {
        p_org: ctx.organization.id,
        p_pipeline: z.string().uuid().parse(pipelineId),
        p_archived: z.boolean().parse(archived),
      }),
      "archivePipeline",
    );
    return undefined;
  });
}

const stageSchema = z.object({
  name: z.string().trim().min(1).max(80),
  kind: z.enum(["open", "won", "lost"]),
  probability: z.coerce.number().int().min(0).max(100),
  color: z.enum(STAGE_COLORS).optional(),
  required_fields: z.array(z.enum(["value", "expected_close_date", "contact_id", "company_id"])).default([]),
});

export async function saveStage(pipelineId: string, input: unknown, stageId?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(stageSchema, input);
    const supabase = await createClient();
    if (stageId) {
      unwrap(
        await supabase
          .from("pipeline_stages")
          .update(data)
          .eq("id", z.string().uuid().parse(stageId))
          .select("id")
          .single(),
        "updateStage",
      );
      return undefined;
    }
    const { data: last } = await supabase
      .from("pipeline_stages")
      .select("sort_order")
      .eq("pipeline_id", pipelineId)
      .eq("kind", "open")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    unwrap(
      await supabase.from("pipeline_stages").insert({
        ...data,
        organization_id: ctx.organization.id,
        pipeline_id: z.string().uuid().parse(pipelineId),
        sort_order: (last?.sort_order ?? 0) + 1,
      }),
      "createStage",
    );
    return undefined;
  }, "Stage saved");
}

export async function reorderStages(stageIds: string[]) {
  return runAction(async () => {
    const supabase = await createClient();
    const ids = z.array(z.string().uuid()).max(30).parse(stageIds);
    for (const [i, id] of ids.entries())
      unwrap(
        await supabase
          .from("pipeline_stages")
          .update({ sort_order: i + 1 })
          .eq("id", id),
      );
    return undefined;
  });
}

export async function deleteStage(stageId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    const result = await supabase.rpc("workspace_delete_pipeline_stage", {
      p_org: ctx.organization.id,
      p_stage: z.string().uuid().parse(stageId),
    });
    if (result.error?.code === "23503")
      throw new ActionError("Move the deals out of this stage before deleting it.", "in_use");
    unwrap(result, "deleteStage");
  });
}

/* ----------------------------- Lead config -------------------------------- */

const statusSchema = z.object({
  name: z.string().trim().min(1).max(60),
  name_ar: z.string().trim().max(60).optional().nullable(),
  category: z.enum(["open", "qualified", "unqualified"]),
  color: z.enum(["slate", "blue", "indigo", "violet", "green", "amber", "red"]),
});

export async function addLeadStatus(input: unknown) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const data = parseInput(statusSchema, input);
    const supabase = await createClient();
    const key = `${
      data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "")
        .slice(0, 30) || "status"
    }_${Math.floor(Math.random() * 1000)}`;
    const { data: last } = await supabase
      .from("lead_statuses")
      .select("sort_order")
      .eq("organization_id", ctx.organization.id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    unwrap(
      await supabase
        .from("lead_statuses")
        .insert({ ...data, key, organization_id: ctx.organization.id, sort_order: (last?.sort_order ?? 0) + 1 }),
      "addStatus",
    );
    return undefined;
  }, "Status added");
}

export async function toggleLeadConfig(table: "lead_statuses" | "lead_sources", id: string, active: boolean) {
  return runAction(async () => {
    await requireSettings();
    const supabase = await createClient();
    const t = z.enum(["lead_statuses", "lead_sources"]).parse(table);
    const rowId = z.string().uuid().parse(id);
    if (t === "lead_statuses" && !active) {
      const { data: row } = await supabase.from("lead_statuses").select("is_system").eq("id", rowId).maybeSingle();
      if (row?.is_system) throw new ActionError("System statuses can be renamed but not disabled.", "rule");
    }
    unwrap(await supabase.from(t).update({ is_active: active }).eq("id", rowId).select("id").single(), "toggleConfig");
    return undefined;
  });
}

export async function renameLeadConfig(
  table: "lead_statuses" | "lead_sources",
  id: string,
  name: string,
  nameAr?: string,
) {
  return runAction(async () => {
    await requireSettings();
    const supabase = await createClient();
    unwrap(
      await supabase
        .from(z.enum(["lead_statuses", "lead_sources"]).parse(table))
        .update({ name: z.string().trim().min(1).max(60).parse(name), name_ar: nameAr?.trim() || null })
        .eq("id", z.string().uuid().parse(id))
        .select("id")
        .single(),
      "renameConfig",
    );
    return undefined;
  }, "Saved");
}

export async function addLeadSource(name: string) {
  return runAction(async () => {
    const ctx = await requireSettings();
    const supabase = await createClient();
    const clean = z.string().trim().min(1).max(60).parse(name);
    unwrap(
      await supabase.from("lead_sources").insert({
        organization_id: ctx.organization.id,
        name: clean,
        key: `${clean
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .slice(0, 30)}_${Math.floor(Math.random() * 1000)}`,
        sort_order: 50,
      }),
      "addSource",
    );
    return undefined;
  }, "Source added");
}

/* ----------------------------- Custom fields ------------------------------ */

export async function saveCustomField(input: Record<string, unknown>) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "customization.manage"))
      throw new ActionError("You do not have permission to manage custom fields.", "forbidden");
    const data = parseInput(customFieldSchema, input);
    const options = (data.options ?? "")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean)
      .slice(0, 50);
    if ((data.field_type === "select" || data.field_type === "multiselect") && options.length === 0)
      throw new ActionError("Add at least one option.", "validation", { options: "Add at least one option." });
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("custom_field_definitions")
        .insert({ ...data, options, organization_id: ctx.organization.id }),
      "createCustomField",
    );
    return undefined;
  }, "Field created");
}

export async function toggleCustomField(id: string, active: boolean) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("custom_field_definitions")
        .update({ is_active: active })
        .eq("id", z.string().uuid().parse(id))
        .select("id")
        .single(),
      "toggleField",
    );
    return undefined;
  });
}

export async function createTag(name: string, color: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    unwrap(
      await supabase.from("tags").insert({
        organization_id: ctx.organization.id,
        name: z.string().trim().min(1).max(50).parse(name),
        color: z.enum(["slate", "blue", "indigo", "violet", "green", "amber", "red"]).parse(color),
      }),
      "createTag",
    );
    return undefined;
  }, "Tag created");
}

export async function deleteTag(id: string) {
  return runAction(async () => {
    const supabase = await createClient();
    const ctx = await getWorkspace();
    unwrap(
      await supabase.rpc("workspace_delete_tag", {
        p_org: ctx.organization.id,
        p_tag: z.string().uuid().parse(id),
      }),
      "deleteTag",
    );
    return undefined;
  });
}

/* ---------------------------- Support access ------------------------------ */

export async function decideSupportAccess(grantId: string, approve: boolean) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("decide_support_access", { p_grant_id: z.string().uuid().parse(grantId), p_approve: approve }),
      "decideSupport",
    );
    return undefined;
  });
}

export async function revokeSupportAccess(grantId: string) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("revoke_support_access", { p_grant_id: z.string().uuid().parse(grantId) }),
      "revokeSupport",
    );
    return undefined;
  });
}
