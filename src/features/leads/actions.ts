"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCustomFields } from "@/features/crm/lookups";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite, stripReadOnlyFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { validateCustomFields } from "@/lib/validation/custom-fields";
import { convertLeadSchema, leadSchema } from "@/lib/validation/schemas";

export async function saveLead(input: Record<string, unknown>, leadId?: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, leadId ? "leads.update" : "leads.create"))
      throw new ActionError("You do not have permission to perform this action.", "forbidden");
    const data = parseInput(leadSchema, input);
    const supabase = await createClient();
    const defs = await getCustomFields(ctx.organization.id, "lead");
    let existingCustom: Record<string, unknown> = {};
    if (leadId) {
      const { data: current } = await supabase
        .from("leads")
        .select("custom_fields, owner_id")
        .eq("id", leadId)
        .maybeSingle();
      if (!current) throw new ActionError("Lead not found.", "not_found");
      existingCustom = (current.custom_fields as Record<string, unknown>) ?? {};
    }
    const custom = validateCustomFields(
      defs,
      data.custom_fields as Record<string, unknown> | undefined,
      existingCustom,
    );
    if (Object.keys(custom.errors).length)
      throw new ActionError("Please correct the highlighted fields.", "validation", custom.errors);

    if (data.owner_id && data.owner_id !== ctx.userId && !canWrite(ctx, "leads.assign")) {
      throw new ActionError("You cannot assign leads to other users.", "forbidden");
    }
    const payload = stripReadOnlyFields(ctx, "lead", { ...data, custom_fields: custom.values });

    if (leadId) {
      unwrap(
        await supabase.from("leads").update(payload).eq("id", z.string().uuid().parse(leadId)).select("id").single(),
        "updateLead",
      );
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

const bulkSchema = z.object({
  action: z.enum(["assign", "status", "archive", "unarchive", "delete", "priority"]),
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
      archive: "leads.update",
      unarchive: "leads.update",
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
      case "status":
        patch = { status_id: z.string().uuid().parse(input.value) };
        break;
      case "priority":
        patch = { priority: z.enum(["low", "medium", "high", "urgent"]).parse(input.value) };
        break;
      case "archive":
        patch = { archived_at: new Date().toISOString() };
        break;
      case "unarchive":
        patch = { archived_at: null };
        break;
      default:
        patch = { deleted_at: new Date().toISOString() };
    }
    const updated = unwrap(await supabase.from("leads").update(patch).in("id", input.ids).select("id"), "bulkLead") as {
      id: string;
    }[];
    if (updated.length === 0)
      throw new ActionError("None of the selected leads could be updated with your permissions.", "forbidden");
    return { updated: updated.length, requested: input.ids.length };
  }, "Leads updated");
}

export async function moveLeadStatus(leadId: string, statusId: string) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "leads.update"))
      throw new ActionError("You do not have permission to perform this action.", "forbidden");
    const supabase = await createClient();
    const { data } = await supabase
      .from("leads")
      .update({ status_id: z.string().uuid().parse(statusId) })
      .eq("id", z.string().uuid().parse(leadId))
      .select("id");
    if (!data?.length) throw new ActionError("You cannot change this lead.", "forbidden");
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
      .maybeSingle();
    const result = unwrap(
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
    ) as { contact_id: string; deal_id: string | null; already_converted: boolean };
    revalidatePath(`/[locale]/app/leads/${leadId}`, "page");
    return result;
  }, "Lead converted");
}

export async function resolveDuplicateAction(
  candidateId: string,
  action: "not_duplicate" | "archive_record" | "merge_into_match",
) {
  return runAction(async () => {
    const supabase = await createClient();
    unwrap(
      await supabase.rpc("resolve_duplicate", {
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
      .select("id");
    if (!data?.length) throw new ActionError("You cannot delete this lead.", "forbidden");
    return undefined;
  });
}
