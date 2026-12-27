import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { quotationLogoPath } from "@/features/quotations/pdf-model";
import { workspaceChoices } from "./workspace-selector";
import type { OrgSummary } from "./session";
import {
  emptySelectorPreference,
  selectorPreference,
  orderedSelectorChoices,
} from "./workspace-selector-preference-model";
export const readWorkspaceSelectorPreference = cache(async () => {
  try {
    const db = await createClient();
    const result = await db.rpc("workspace_selector_preference", { p_operation: "read" });
    return result.error ? null : result.data;
  } catch {
    return null;
  }
});
export async function readWorkspaceSelectorChoices(orgs: readonly OrgSummary[]) {
  const choices = workspaceChoices(orgs);
  const preference = selectorPreference(await readWorkspaceSelectorPreference(), choices);
  const logos = new Map<string, string>();
  if (!choices.length) return orderedSelectorChoices(choices, emptySelectorPreference, logos);
  try {
    const db = await createClient();
    const { data, error } = await db
      .from("organizations")
      .select("id,branding")
      .in(
        "id",
        choices.map((c) => c.id),
      );
    if (!error && data) {
      const allowed = new Set(choices.map((c) => c.id));
      await Promise.all(
        data
          .filter((o) => allowed.has(o.id))
          .map(async (o) => {
            const path = quotationLogoPath(o.id, o.branding?.logo_path);
            if (!path) return;
            const { data, error } = await db.storage.from("org-branding").createSignedUrl(path, 300);
            if (!error && data?.signedUrl) logos.set(o.id, data.signedUrl);
          }),
      );
    }
  } catch {}
  return orderedSelectorChoices(choices, preference, logos);
}
