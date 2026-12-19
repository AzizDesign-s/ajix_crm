"use server";
import { runAction, parseInput, unwrap, ActionError } from "@/lib/actions";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { billingDefaultsSchema, generalSettingsSchema, regionalSchema } from "./settings-config";

export async function updateSettingsSection(section: "general" | "regional" | "business", values: unknown) {
  return runAction(async () => {
    await requirePlatformAction("settings.manage");
    let changes: Record<string, unknown>;
    if (section === "general") {
      const { terms_url, privacy_url, dpa_url, ...identity } = parseInput(generalSettingsSchema, values);
      changes = { identity, legal: { terms_url, privacy_url, dpa_url } };
    } else if (section === "regional") {
      changes = { localization: parseInput(regionalSchema, values) };
    } else if (section === "business") {
      changes = { billing_defaults: parseInput(billingDefaultsSchema, values) };
    } else {
      throw new ActionError("Unknown settings section.", "bad_settings_section");
    }
    const db = await createClient();
    unwrap(await db.rpc("platform_settings_patch", { p_changes: changes }), "platformSettings");
    return null;
  });
}
