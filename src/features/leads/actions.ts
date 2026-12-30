"use server";

import { withStageRequirementMessage } from "@/features/deals/stage-requirement-feedback";
import { getLocale, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { unavailableWorkspaceEdit, updateWorkspaceRecordVersion } from "@/features/records/workspace-record-revision";
import { getCustomFields, getLeadStatuses } from "@/features/crm/lookups";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { checkRecordLayout } from "@/features/customization/record-layout-read";
import { canWrite, stripReadOnlyFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { validateCustomFields } from "@/lib/validation/custom-fields";
import { localizedCustomFieldMessages } from "@/lib/validation/custom-field-messages";
import { convertLeadSchema, leadSchema } from "@/lib/validation/schemas";
import { leadMatchList, leadMatchTerms, type LeadMatch } from "./lead-match-model";

export async function saveLead(input: Record<string, unknown>, leadId?: string, expectedUpdatedAt?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, leadId ? "leads.update" : "leads.create"))
      throw new ActionError("You do not have permission to perform this action.", "forbidden");
    const data = parseInput(leadSchema, input);
    const supabase = await createClient();
    const defs = await getCustomFields(ctx.organization.id, "lead");
    let existingCustom: Record<string, unknown> = {};
    if (leadId) {
      let query = supabase
        .from("leads")
        .select("custom_fields")
        .eq("id", z.uuid().parse(leadId))
        .eq("organization_id", ctx.organization.id)
        .is("archived_at", null)
        .is("deleted_at", null);
      if (expectedUpdatedAt !== undefined) query = query.is("deleted_at", null).eq("updated_at", expectedUpdatedAt);
      const { data: current } = await query.maybeSingle();
      if (!current)
        return unavailableWorkspaceEdit(expectedUpdatedAt, {
          client: supabase,
          table: "leads",
          org: ctx.organization.id,
          id: leadId,
        });
      existingCustom = (current.custom_fields as Record<string, unknown>) ?? {};
    }
    const custom = validateCustomFields(
      defs,
      data.custom_fields as Record<string, unknown> | undefined,
      existingCustom,
      await localizedCustomFieldMessages(),
    );
    const layoutErrors = await checkRecordLayout(ctx, "lead", {
      values: data,
      custom: custom.values,
      customKeys: defs.map((d) => d.key),
      update: Boolean(leadId),
    });
    const errors = { ...layoutErrors, ...custom.errors };
    if (Object.keys(errors).length)
      throw new ActionError("Please correct the highlighted fields.", "validation", errors);

    if (data.owner_id && data.owner_id !== ctx.userId && !canWrite(ctx, "leads.assign")) {
      throw new ActionError("You cannot assign leads to other users.", "forbidden");
    }
    const payload = stripReadOnlyFields(ctx, "lead", { ...data, custom_fields: custom.values });
    if (leadId) delete payload.status_id;
    else if (payload.status_id) {
      const target = (await getLeadStatuses(ctx.organization.id)).find((status) => status.id === payload.status_id);
      if (!target?.is_active || target.category === "unqualified" || target.category === "converted") {
        const t = await getTranslations("qualification");
        throw new ActionError(t(target?.category === "unqualified" ? "reasonRequired" : "moveFailed"), "validation");
      }
    }

    if (leadId) {
      await updateWorkspaceRecordVersion(supabase, "leads", ctx.organization.id, leadId, payload, expectedUpdatedAt);
      revalidatePath(`/[locale]/app/leads/${leadId}`, "page");
      return { id: leadId };
    }
    const created = unwrap(
      await supabase
        .from("leads")
        .insert({ ...payload, organization_id: ctx.organization.id, owner_id: data.owner_id ?? ctx.userId })
        .select("id")
        .single(),
      "createLead",
    );
    return { id: created.id as string };
  }, "Lead saved");
}

/** Leads and contacts this person may open that already use the phone or email being typed. */
export async function findLeadMatches(input: { email: string | null; phone: string | null }): Promise<LeadMatch[]> {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "leads.create")) return [];
  const terms = leadMatchTerms(String(input?.email ?? ""), String(input?.phone ?? ""));
  if (!terms) return [];
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_lead_matches", { p_org: ctx.organization.id, p_email: terms.email, p_phone: terms.phone });
  const rows = leadMatchList.safeParse(error ? null : data);
  return rows.success ? rows.data : [];
}

const bulkSchema = z.object({
  action: z.enum(["assign", "status", "delete", "priority"]),
  ids: z.array(z.string().uuid()).min(1).max(500),
  value: z.string().max(64).optional(),
});

export async function bulkLeadAction(action: string, ids: string[], value?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const input = parseInput(bulkSchema, { action, ids, value });
    const supabase = await createClient();
    const required = {
      assign: "leads.assign",
      status: "leads.update",
      priority: "leads.update",
      delete: "leads.delete",
    }[input.action];
    if (!canWrite(ctx, required))
      throw new ActionError("You do not have permission to perform this action.", "forbidden");

    let patch: Record<string, unknown>;
    switch (input.action) {
      case "assign":
        patch = { owner_id: z.string().uuid().parse(input.value) };
        break;
      case "status": {
        const id = z.uuid().parse(input.value);
        const target = (await getLeadStatuses(ctx.organization.id)).find(
          (status) => status.id === id && status.is_active,
        );
        if (!target || target.category === "converted" || target.category === "unqualified") {
          const t = await getTranslations("qualification");
          throw new ActionError(t(target?.category === "unqualified" ? "reasonRequired" : "moveFailed"), "validation");
        }
        patch = { status_id: id };
        break;
      }
      case "priority":
        patch = { priority: z.enum(["low", "medium", "high", "urgent"]).parse(input.value) };
        break;
      default:
        patch = { deleted_at: new Date().toISOString() };
    }
    let write = supabase.from("leads").update(patch).in("id", input.ids).eq("organization_id", ctx.organization.id);
    write = write.is("deleted_at", null).is("archived_at", null);
    if (input.action !== "delete") write = write.is("converted_at", null);
    const updated = unwrap(await write.select("id"), "bulkLead") as {
      id: string;
    }[];
    if (updated.length === 0)
      throw new ActionError("None of the selected leads could be updated with your permissions.", "forbidden");
    return { updated: updated.length, requested: input.ids.length };
  }, "Leads updated");
}

export async function moveLeadStatus(leadId: string, statusId: string, expectedStatus: string, reason?: string) {
  return runAction(async () => {
    const [ctx, t, locale] = await Promise.all([getWorkspace(), getTranslations("qualification"), getLocale()]);
    if (!canWrite(ctx, "leads.update")) throw new ActionError(t("moveFailed"), "forbidden");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("workspace_move_lead_status", {
      p_org: ctx.organization.id,
      p_lead: z.uuid().parse(leadId),
      p_target: z.uuid().parse(statusId),
      p_expected: z.uuid().parse(expectedStatus),
      p_reason: reason ?? null,
      p_locale: locale,
    });
    if (error?.code === "22023") throw new ActionError(t("reasonRequired"), "validation");
    if (error || data !== true) throw new ActionError(t("moveFailed"), "forbidden");
    revalidatePath("/[locale]/app/leads", "page");
    revalidatePath("/[locale]/app/leads/board", "page");
    revalidatePath("/[locale]/app/leads/[id]", "page");
    return undefined;
  });
}

export async function convertLeadAction(leadId: string, input: unknown) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "leads.convert"))
      throw new ActionError("You do not have permission to convert leads.", "forbidden");
    const data = parseInput(convertLeadSchema, input);
    const supabase = await createClient();
    const { data: lead } = await supabase
      .from("leads")
      .select("company_name, full_name")
      .eq("id", leadId)
      .eq("organization_id", ctx.organization.id)
      .maybeSingle();
    if (!lead) throw new ActionError("Lead not found.", "not_found");
    const result = (await withStageRequirementMessage(async () =>
      unwrap(
        await supabase.rpc("convert_lead", {
          p_lead_id: z.string().uuid().parse(leadId),
          p_payload: {
            contact_mode: data.contact_mode,
            contact_id: data.contact_id,
            company_mode: data.company_mode,
            company_id: data.company_id,
            company: { name: data.company_name ?? lead?.company_name ?? lead?.full_name },
            create_deal: data.create_deal,
            deal: {
              name: data.deal_name,
              value: data.deal_value,
              pipeline_id: data.pipeline_id,
              stage_id: data.stage_id,
              expected_close_date: data.expected_close_date,
            },
          },
        }),
        "convertLead",
      ),
    )) as { contact_id: string; deal_id: string | null; already_converted: boolean };
    revalidatePath(`/[locale]/app/leads/${leadId}`, "page");
    return result;
  }, "Lead converted");
}

export async function resolveDuplicateAction(candidateId: string, action: "not_duplicate" | "archive_record") {
  return runAction(async () => {
    const ctx = await getWorkspace();
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("workspace_resolve_lead_duplicate", {
        p_org: ctx.organization.id,
        p_candidate_id: z.string().uuid().parse(candidateId),
        p_action: z.enum(["not_duplicate", "archive_record", "merge_into_match"]).parse(action),
      }),
      "resolveDuplicate",
    );
    return undefined;
  });
}

export async function deleteLead(leadId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "leads.delete"))
      throw new ActionError("You do not have permission to delete leads.", "forbidden");
    const supabase = await createClient();
    const { data } = await supabase
      .from("leads")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", z.string().uuid().parse(leadId))
      .eq("organization_id", ctx.organization.id)
      .select("id");
    if (!data?.length) throw new ActionError("You cannot delete this lead.", "forbidden");
    return undefined;
  });
}
