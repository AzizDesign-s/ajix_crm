import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  download: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
vi.mock("@/features/profile/workspace-photo-storage", () => ({
  getWorkspacePhotoUser: mocks.user,
  workspacePhotoStorage: () => ({ upload: mocks.upload, remove: mocks.remove, download: mocks.download }),
}));
vi.mock("@/features/platform/profile-photo-storage", () => ({
  ownProfilePhotoObject: (userId: string) => userId + "/avatar.webp",
}));
import sharp from "sharp";
import { GET } from "@/app/api/profile/photo/route";
import { saveOwnWorkspacePhoto } from "@/features/profile/workspace-photo-action";
const own = "11111111-1111-4111-8111-111111111111";

describe("workspace self-only photo endpoints", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue(own);
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
  });
  it("ignores a supplied different user id and serves only self with no-store", async () => {
    const source = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#123456" } })
      .png()
      .toBuffer();
    const f = new FormData();
    f.set("mode", "upload");
    f.set("user_id", "22222222-2222-4222-8222-222222222222");
    f.set("photo", new File([new Uint8Array(source)], "fixture.png", { type: "image/png" }));
    expect(await saveOwnWorkspacePhoto(f)).toMatchObject({ ok: true });
    expect(mocks.upload.mock.calls[0]?.[0]).toBe(own + "/avatar.webp");
    const encoded = mocks.upload.mock.calls[0]?.[1] as Buffer;
    mocks.download.mockResolvedValue({
      data: new Blob([new Uint8Array(encoded)], { type: "image/webp" }),
      error: null,
    });
    const response = await GET();
    expect(mocks.download).toHaveBeenCalledWith(own + "/avatar.webp");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("denies missing or read-only write access before touching storage", async () => {
    mocks.user.mockResolvedValue(null);
    const f = new FormData();
    f.set("mode", "remove");
    expect(await saveOwnWorkspacePhoto(f)).toMatchObject({ ok: false });
    expect((await GET()).status).toBe(404);
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
