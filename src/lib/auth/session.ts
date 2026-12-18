import "server-only";
import { cache } from "react";
import { isSupabaseConfigured } from "@/config/env";
import { createClient } from "@/lib/supabase/server";

export type OrgSummary = {
  id: string;
  name: string;
  slug: string;
  status: string;
  role_name: string;
  membership_status: string;
  access_level: "write" | "read" | "none";
};

export type AccessSummary = {
  user_id: string;
  email: string;
  full_name: string | null;
  locale: "en" | "ar";
  theme: "light" | "dark" | "system";
  aal: "aal1" | "aal2";
  platform: {
    role_key: string;
    role_name: string;
    status: string;
    mfa_required: boolean;
    permissions: string[];
  } | null;
  organizations: OrgSummary[];
};

/** Current user's identity, platform role and organization memberships (cached per request). */
export const getAccessSummary = cache(async (): Promise<AccessSummary | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) return null;
  const { data, error } = await supabase.rpc("my_access_summary");
  if (error || !data) return null;
  return data as AccessSummary;
});
