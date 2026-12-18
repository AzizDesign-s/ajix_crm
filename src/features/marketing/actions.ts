"use server";

import { z } from "zod";
import { integrations } from "@/config/server-env";
import { ActionError, parseInput, runAction, unwrap } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { encryptSecret } from "@/lib/security/crypto";
import { createClient } from "@/lib/supabase/server";
import { campaignSchema, metaPageSchema, webFormSchema } from "@/lib/validation/schemas";

async function requireIntegrations() {
  const ctx = await getWorkspace();
  if (!canWrite(ctx, "integrations.manage"))
    throw new ActionError("You do not have permission to manage integrations.", "forbidden");
  return ctx;
}

const origins = (raw: string | null | undefined) =>
  (raw ?? "")
    .split(/[\s,]+/)
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter((o) => /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o))
    .slice(0, 20);

export async function saveWebForm(input: Record<string, unknown>, id?: string) {
  return runAction(async () => {
    const ctx = await requireIntegrations();
    const data = parseInput(webFormSchema, input);
    const supabase = await createClient();
    const row = {
      name: data.name,
      allowed_origins: origins(data.allowed_origins),
      default_owner_id: data.default_owner_id ?? null,
      campaign_id: data.campaign_id ?? null,
      success_message: data.success_message,
    };
    if (id) {
      unwrap(
        await supabase.from("web_forms").update(row).eq("id", z.string().uuid().parse(id)).select("id").single(),
        "updateForm",
      );
      return { id };
    }
    const created = unwrap(
      await supabase
        .from("web_forms")
        .insert({ ...row, organization_id: ctx.organization.id, created_by: ctx.userId })
        .select("id")
        .single(),
      "createForm",
    );
    return { id: created.id as string };
  }, "Form saved");
}

export async function toggleWebForm(id: string, active: boolean) {
  return runAction(async () => {
    await requireIntegrations();
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("web_forms")
        .update({ is_active: active })
        .eq("id", z.string().uuid().parse(id))
        .select("id")
        .single(),
      "toggleForm",
    );
    return undefined;
  });
}

export async function connectMetaPage(input: unknown) {
  return runAction(async () => {
    const ctx = await requireIntegrations();
    if (!integrations.encryption)
      throw new ActionError(
        "INTEGRATION_ENCRYPTION_KEY must be configured before storing access tokens.",
        "not_configured",
      );
    const data = parseInput(metaPageSchema, input);
    const supabase = await createClient();
    const formIds = (data.form_ids ?? "")
      .split(/[\s,]+/)
      .filter((f) => /^\d{5,25}$/.test(f))
      .slice(0, 50);
    unwrap(
      await supabase.from("meta_page_connections").insert({
        organization_id: ctx.organization.id,
        page_id: data.page_id,
        page_name: data.page_name ?? null,
        form_ids: formIds,
        access_token_ciphertext: encryptSecret(data.access_token),
        default_owner_id: data.default_owner_id ?? null,
        campaign_id: data.campaign_id ?? null,
        created_by: ctx.userId,
      }),
      "connectMeta",
    );
    await supabase
      .from("integration_configurations")
      .upsert(
        { organization_id: ctx.organization.id, provider: "meta_lead_ads", status: "active", updated_by: ctx.userId },
        { onConflict: "organization_id,provider" },
      );
    return undefined;
  }, "Page connected");
}

export async function toggleMetaPage(id: string, active: boolean) {
  return runAction(async () => {
    await requireIntegrations();
    const supabase = await createClient();
    unwrap(
      await supabase
        .from("meta_page_connections")
        .update({ is_active: active })
        .eq("id", z.string().uuid().parse(id))
        .select("id")
        .single(),
      "toggleMeta",
    );
    return undefined;
  });
}

export async function deleteMetaPage(id: string) {
  return runAction(async () => {
    await requireIntegrations();
    const supabase = await createClient();
    unwrap(await supabase.from("meta_page_connections").delete().eq("id", z.string().uuid().parse(id)));
    return undefined;
  });
}

export async function saveCampaign(input: Record<string, unknown>) {
  return runAction(async () => {
    const ctx = await getWorkspace();
    if (!canWrite(ctx, "marketing.manage"))
      throw new ActionError("You do not have permission to manage campaigns.", "forbidden");
    const data = parseInput(campaignSchema, input);
    const supabase = await createClient();
    const created = unwrap(
      await supabase
        .from("campaigns")
        .insert({ ...data, organization_id: ctx.organization.id, created_by: ctx.userId, owner_id: ctx.userId })
        .select("id")
        .single(),
      "createCampaign",
    );
    return { id: created.id as string };
  }, "Campaign created");
}
