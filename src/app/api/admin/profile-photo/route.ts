import { getAccessSummary } from "@/lib/auth/session";
import { PROFILE_PHOTO_OUTPUT_BYTES } from "@/features/platform/profile-photo-model";
import {
  ownProfilePhotoObject,
  profilePhotoStorage,
  selfProfilePhotoUser,
} from "@/features/platform/profile-photo-storage";

export const runtime = "nodejs";

const headers = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

export async function GET() {
  const userId = selfProfilePhotoUser(await getAccessSummary());
  if (!userId) return new Response(null, { status: 404, headers });
  try {
    const { data, error } = await profilePhotoStorage().download(ownProfilePhotoObject(userId));
    if (
      error ||
      !data ||
      data.size > PROFILE_PHOTO_OUTPUT_BYTES ||
      (data.type !== "image/webp" && data.type !== "application/octet-stream")
    ) {
      return new Response(null, { status: 404, headers });
    }
    return new Response(data, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
