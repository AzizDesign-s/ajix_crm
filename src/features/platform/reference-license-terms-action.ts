"use server";
import { requirePlatformAction } from "@/lib/auth/platform";
import { createClient } from "@/lib/supabase/server";
import { referenceTermInput } from "./reference-license-terms-model";
export async function saveReferenceLicenseTerm(version: string, fields: FormData) {
  const parsed = referenceTermInput(version, fields);
  if (!parsed) return "invalid" as const;
  try {
    await requirePlatformAction("packages.manage");
    const db = await createClient();
    const { error } = await db.rpc("set_package_version_license_term", parsed);
    return error ? ("unavailable" as const) : ("saved" as const);
  } catch {
    return "unavailable" as const;
  }
}
