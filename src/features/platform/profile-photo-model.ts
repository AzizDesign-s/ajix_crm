export const PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;
export const PROFILE_PHOTO_OUTPUT_BYTES = 64 * 1024;
export const PROFILE_PHOTO_MAX_EDGE = 4096;
export const PROFILE_PHOTO_ACCEPT = "image/png,image/jpeg,image/webp";
export const PROFILE_PHOTO_API = "/api/admin/profile-photo";

export type PhotoInputError =
  "profile_photo_type" | "profile_photo_size" | "profile_photo_pixels" | "profile_photo_invalid";
export function inputPhotoError(file: File): PhotoInputError | undefined {
  if (!file.size) return "profile_photo_invalid";
  if (file.size > PROFILE_PHOTO_BYTES) return "profile_photo_size";
  if (file.type && !PROFILE_PHOTO_ACCEPT.split(",").includes(file.type)) return "profile_photo_type";
}
