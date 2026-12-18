import "server-only";
import { createClient } from "@/lib/supabase/server";
import { billingDefaults, regionalConfig } from "./settings-config";

export async function getRegionalDefaults() {
  const db = await createClient();
  const { data } = await db.rpc("platform_settings_read", { p_key: "localization" });
  return regionalConfig(data);
}
export async function getInvoiceTermsDefaults() {
  const db = await createClient();
  const { data } = await db.rpc("platform_settings_read", { p_key: "billing_defaults" });
  return billingDefaults(data);
}
