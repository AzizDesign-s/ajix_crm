"use server";

import { revalidatePath } from "next/cache";
import { getPlatformAccess } from "@/lib/auth/platform";
import type { ActionResult } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import { prepareProfilePhoto, ProfilePhotoInputError } from "./profile-photo-image";
import { ownProfilePhotoObject, profilePhotoStorage } from "./profile-photo-storage";
import { validDisplayName } from "./settings-personal-model";

type SavedProfile = { photo: "uploaded" | "removed" | "unchanged"; name?: string };
type ProfileSave = ActionResult<SavedProfile> & { photoSaved?: SavedProfile["photo"] };

function invalid(code: string): ProfileSave {
  return { ok: false, code, error: "Choose a valid profile photo." };
}

export async function saveOwnPlatformProfile(data: FormData): Promise<ProfileSave> {
  const { userId } = await getPlatformAccess();
  const mode = data.get("mode");
  const rawName = data.get("name");
  const name = rawName === null ? undefined : typeof rawName === "string" ? validDisplayName(rawName) : null;
  if (name === null) return { ok: false, code: "profile_name_invalid", error: "Enter a valid display name." };

  let bytes: Buffer | undefined;
  if (mode === "upload") {
    const file = data.get("photo");
    if (!(file instanceof File)) return invalid("profile_photo_invalid");
    try {
      bytes = await prepareProfilePhoto(file);
    } catch (error) {
      return invalid(error instanceof ProfilePhotoInputError ? error.code : "profile_photo_invalid");
    }
  } else if (mode !== "remove" && mode !== "keep") {
    return invalid("profile_photo_invalid");
  }

  let photo: SavedProfile["photo"] = "unchanged";
  if (mode !== "keep") {
    try {
      const bucket = profilePhotoStorage();
      const path = ownProfilePhotoObject(userId);
      const { error } = bytes
        ? await bucket.upload(path, bytes, { upsert: true, contentType: "image/webp", cacheControl: "0" })
        : await bucket.remove([path]);
      if (error) {
        logger.warn("Profile photo storage declined update", { operation: mode, kind: error.name });
        return { ok: false, code: "profile_photo_failed", error: "Could not update your profile photo." };
      }
      photo = mode === "upload" ? "uploaded" : "removed";
    } catch {
      logger.warn("Profile photo storage unavailable", { operation: mode });
      return { ok: false, code: "profile_photo_failed", error: "Could not update your profile photo." };
    }
  }
  if (name !== undefined) {
    try {
      const db = await createClient();
      const { error } = await db.rpc("save_my_platform_display_name", { p_name: name });
      if (error) throw new Error("profile_name_failed");
    } catch {
      if (photo !== "unchanged") revalidatePath("/[locale]/admin", "layout");
      return { ok: false, code: "profile_name_failed", error: "Could not save your name.", photoSaved: photo };
    }
  }

  revalidatePath("/[locale]/admin", "layout");
  return { ok: true, data: { name, photo } };
}
