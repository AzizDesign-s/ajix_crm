import { describe, expect, it } from "vitest";
import { workspacePhotoUser } from "@/features/profile/workspace-photo-model";
const summary = { user_id: "self" };
const workspace = { ok: true as const, ctx: { userId: "self", accessLevel: "write" as const } };
describe("workspace photo authorization", () => {
  it("requires the same authenticated user and usable workspace", () => {
    expect(workspacePhotoUser(null, workspace)).toBeNull();
    expect(workspacePhotoUser(summary, { ok: false })).toBeNull();
    expect(workspacePhotoUser({ user_id: "other" }, workspace)).toBeNull();
    expect(workspacePhotoUser(summary, workspace, true)).toBe("self");
  });
  it("allows only read of a self photo in an expired read-only workspace", () => {
    const read = { ...workspace, ctx: { ...workspace.ctx, accessLevel: "read" as const } };
    expect(workspacePhotoUser(summary, read)).toBe("self");
    expect(workspacePhotoUser(summary, read, true)).toBeNull();
  });
});
