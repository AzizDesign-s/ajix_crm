import "server-only";
import { cache } from "react";
import { getAccessSummary } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

import { PROFILE_PHOTO_API } from "./profile-photo-model";

export function selfProfilePhotoUser(summary: Awaited<ReturnType<typeof getAccessSummary>>) {
  return summary?.platform?.status === "active" && (!summary.platform.mfa_required || summary.aal === "aal2")
    ? summary.user_id
    : null;
}

export function profilePhotoStorage() {
  return createAdminClient().storage.from("platform-profile-photos");
}

export function ownProfilePhotoObject(userId: string) {
  return userId + "/avatar.webp";
}

export const readOwnProfilePhoto = cache(async (): Promise<string | undefined> => {
  const userId = selfProfilePhotoUser(await getAccessSummary());
  if (!userId) return;
  try {
    const { data, error } = await profilePhotoStorage().info(ownProfilePhotoObject(userId));
    if (!error && data) {
      const revision = data.lastModified ?? data.updatedAt ?? data.etag ?? data.id;
      return revision ? PROFILE_PHOTO_API + "?v=" + encodeURIComponent(revision) : PROFILE_PHOTO_API;
    }
  } catch {
    // If Storage is unavailable, leave the shell usable with initials.
  }
});
