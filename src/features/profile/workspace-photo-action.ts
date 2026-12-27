"use server";

import { revalidatePath } from "next/cache";
import { prepareProfilePhoto, ProfilePhotoInputError } from "@/features/platform/profile-photo-image";
import { ownProfilePhotoObject } from "@/features/platform/profile-photo-storage";
import type { ActionResult } from "@/lib/errors";
import { getWorkspacePhotoUser, workspacePhotoStorage } from "./workspace-photo-storage";

type Save = ActionResult<{ photo: "uploaded" | "removed" | "unchanged"; name?: string }> & {
  photoSaved?: "uploaded" | "removed" | "unchanged";
};
const failed = { ok: false, code: "profile_photo_failed", error: "Could not update your profile photo." } as const;

export async function saveOwnWorkspacePhoto(data: FormData): Promise<Save> {
  const userId = await getWorkspacePhotoUser(true);
  if (!userId) return failed;
  const mode = data.get("mode");
  let bytes: Buffer | undefined;
  if (mode === "upload") {
    const file = data.get("photo");
    if (!(file instanceof File)) return { ...failed, code: "profile_photo_invalid" };
    try {
      bytes = await prepareProfilePhoto(file);
    } catch (error) {
      return { ...failed, code: error instanceof ProfilePhotoInputError ? error.code : "profile_photo_invalid" };
    }
  } else if (mode !== "remove") return { ...failed, code: "profile_photo_invalid" };
  try {
    const bucket = workspacePhotoStorage();
    const path = ownProfilePhotoObject(userId);
    const { error } = bytes
      ? await bucket.upload(path, bytes, { upsert: true, contentType: "image/webp", cacheControl: "0" })
      : await bucket.remove([path]);
    if (error) return failed;
    revalidatePath("/[locale]/app", "layout");
    return { ok: true, data: { photo: bytes ? "uploaded" : "removed" } };
  } catch {
    return failed;
  }
}
