import "server-only";
import { cache } from "react";
import { getAccessSummary } from "@/lib/auth/session";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { ownProfilePhotoObject } from "@/features/platform/profile-photo-storage";
import { workspacePhotoUser, WORKSPACE_PROFILE_PHOTO_API } from "./workspace-photo-model";

export const getWorkspacePhotoUser = cache(async (write = false) => {
  const [summary, workspace] = await Promise.all([getAccessSummary(), resolveWorkspace()]);
  return workspacePhotoUser(summary, workspace, write);
});

export function workspacePhotoStorage() {
  return createAdminClient().storage.from("workspace-profile-photos");
}

export const readOwnWorkspacePhoto = cache(async () => {
  const userId = await getWorkspacePhotoUser();
  if (!userId) return;
  try {
    const { data, error } = await workspacePhotoStorage().info(ownProfilePhotoObject(userId));
    if (!error && data) {
      const revision = data.lastModified ?? data.updatedAt ?? data.etag ?? data.id;
      return revision
        ? WORKSPACE_PROFILE_PHOTO_API + "?v=" + encodeURIComponent(revision)
        : WORKSPACE_PROFILE_PHOTO_API;
    }
  } catch {
    // Missing storage leaves initials rather than a broken image.
  }
});

export const workspacePhotoAvailable = cache(async () => {
  if (!(await getWorkspacePhotoUser())) return false;
  try {
    const { data, error } = await createAdminClient().storage.getBucket("workspace-profile-photos");
    return !error && Boolean(data && !data.public);
  } catch {
    return false;
  }
});
