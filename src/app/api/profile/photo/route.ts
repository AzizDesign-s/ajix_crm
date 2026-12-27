import { PROFILE_PHOTO_OUTPUT_BYTES } from "@/features/platform/profile-photo-model";
import { ownProfilePhotoObject } from "@/features/platform/profile-photo-storage";
import { getWorkspacePhotoUser, workspacePhotoStorage } from "@/features/profile/workspace-photo-storage";

export const runtime = "nodejs";
const headers = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

export async function GET() {
  const userId = await getWorkspacePhotoUser();
  if (!userId) return new Response(null, { status: 404, headers });
  try {
    const { data, error } = await workspacePhotoStorage().download(ownProfilePhotoObject(userId));
    if (
      error ||
      !data ||
      data.size > PROFILE_PHOTO_OUTPUT_BYTES ||
      !["image/webp", "application/octet-stream"].includes(data.type)
    ) {
      return new Response(null, { status: 404, headers });
    }
    return new Response(data, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
