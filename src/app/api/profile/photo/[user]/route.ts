import { z } from "zod";
import { PROFILE_PHOTO_OUTPUT_BYTES } from "@/features/platform/profile-photo-model";
import { ownProfilePhotoObject } from "@/features/platform/profile-photo-storage";
import { workspacePhotoStorage } from "@/features/profile/workspace-photo-storage";
import { readMemberPhotos } from "@/features/team/member-photos";
import { resolveWorkspace } from "@/lib/auth/workspace";

export const runtime = "nodejs";
const headers = {
  "Cache-Control": "private, no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
};

/** A colleague's photo, only while both people belong to the caller's current workspace. */
export async function GET(_: Request, { params }: { params: Promise<{ user: string }> }) {
  const missing = () => new Response(null, { status: 404, headers });
  const user = z.uuid().safeParse((await params).user);
  const workspace = await resolveWorkspace();
  if (!user.success || !workspace.ok || workspace.ctx.accessLevel === "none") return missing();
  // The database decides who is visible before the private bucket is read.
  if (!(user.data in (await readMemberPhotos(workspace.ctx.organization.id)))) return missing();
  try {
    const { data, error } = await workspacePhotoStorage().download(ownProfilePhotoObject(user.data));
    if (
      error ||
      !data ||
      data.size > PROFILE_PHOTO_OUTPUT_BYTES ||
      !["image/webp", "application/octet-stream"].includes(data.type)
    )
      return missing();
    return new Response(data, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
