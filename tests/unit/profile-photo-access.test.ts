import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({
  summary: vi.fn(),
  access: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  download: vi.fn(),
  refresh: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocked.refresh }));
vi.mock("@/lib/auth/session", () => ({ getAccessSummary: mocked.summary }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ rpc: mocked.rpc }) }));
vi.mock("@/lib/auth/platform", () => ({ getPlatformAccess: mocked.access }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ upload: mocked.upload, remove: mocked.remove, download: mocked.download }) },
  }),
}));

import sharp from "sharp";
import { GET } from "@/app/api/admin/profile-photo/route";
import { saveOwnPlatformProfile } from "@/features/platform/profile-photo-actions";

const uid = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";

describe("private profile photo access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.access.mockResolvedValue({ userId: uid });
    mocked.summary.mockResolvedValue({ user_id: uid, platform: { status: "active", mfa_required: true }, aal: "aal2" });
    mocked.upload.mockResolvedValue({ error: null });
    mocked.remove.mockResolvedValue({ error: null });
    mocked.rpc.mockResolvedValue({ error: null });
  });

  it("uses only the authenticated caller's object for upload, read, and removal", async () => {
    const original = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#123456" } })
      .png()
      .toBuffer();
    const form = new FormData();
    form.set("mode", "upload");
    form.set("user_id", other);
    form.set("photo", new File([new Uint8Array(original)], "fixture.png", { type: "image/png" }));
    expect(await saveOwnPlatformProfile(form)).toMatchObject({ ok: true });
    const call = mocked.upload.mock.calls[0];
    if (!call) throw new Error("Expected the profile photo to be stored");
    const [path, encoded, options] = call;
    expect(path).toBe(uid + "/avatar.webp");
    expect(options.contentType).toBe("image/webp");
    mocked.download.mockResolvedValue({
      data: new Blob([new Uint8Array(encoded)], { type: "image/webp" }),
      error: null,
    });
    const response = await GET();
    expect(mocked.download).toHaveBeenCalledWith(uid + "/avatar.webp");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(response.headers.get("content-type")).toBe("image/webp");
    form.set("mode", "remove");
    expect(await saveOwnPlatformProfile(form)).toMatchObject({ ok: true });
    expect(mocked.remove).toHaveBeenCalledWith([uid + "/avatar.webp"]);
  });

  it("saves photo and display name on one submission, and never saves the name behind a failed photo", async () => {
    const original = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#123456" } })
      .png()
      .toBuffer();
    const form = new FormData();
    form.set("mode", "upload");
    form.set("name", "QA Profile");
    form.set("photo", new File([new Uint8Array(original)], "fixture.png", { type: "image/png" }));
    mocked.upload.mockResolvedValueOnce({ error: { name: "StorageApiError" } });
    expect(await saveOwnPlatformProfile(form)).toMatchObject({ ok: false, code: "profile_photo_failed" });
    expect(mocked.rpc).not.toHaveBeenCalled();

    expect(await saveOwnPlatformProfile(form)).toMatchObject({
      ok: true,
      data: { name: "QA Profile", photo: "uploaded" },
    });
    expect(mocked.rpc).toHaveBeenCalledWith("save_my_platform_display_name", { p_name: "QA Profile" });

    mocked.rpc.mockResolvedValueOnce({ error: true });
    expect(await saveOwnPlatformProfile(form)).toMatchObject({
      ok: false,
      code: "profile_name_failed",
      photoSaved: "uploaded",
    });
  });
  it("does not query storage for anonymous, inactive, or unverified sessions", async () => {
    for (const summary of [
      null,
      { user_id: uid, platform: { status: "suspended", mfa_required: false }, aal: "aal2" },
      { user_id: uid, platform: { status: "active", mfa_required: true }, aal: "aal1" },
    ]) {
      mocked.summary.mockResolvedValue(summary);
      expect((await GET()).status).toBe(404);
    }
    expect(mocked.download).not.toHaveBeenCalled();
  });
});
