import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const photos = z.array(z.object({ user_id: z.uuid(), version: z.number().nullable() })).max(1000);

/** Photo addresses for active colleagues in this workspace. Anything unavailable falls back to initials. */
export const readMemberPhotos = cache(async (orgId: string): Promise<Record<string, string>> => {
  const { data, error } = await (await createClient()).rpc("workspace_member_photos", { p_org: orgId });
  const parsed = photos.safeParse(error ? null : data);
  if (!parsed.success) return {};
  return Object.fromEntries(
    parsed.data.map((p) => [p.user_id, `/api/profile/photo/${p.user_id}?v=${encodeURIComponent(p.version ?? 0)}`]),
  );
});
