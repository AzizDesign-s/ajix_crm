import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { prepareProfilePhoto } from "@/features/platform/profile-photo-image";
import { PROFILE_PHOTO_BYTES } from "@/features/platform/profile-photo-model";

describe("profile photo intake", () => {
  const image = () => sharp({ create: { width: 12, height: 8, channels: 3, background: "#254ee5" } });

  it.each(["png", "jpeg", "webp"] as const)("normalizes %s to a square WebP", async (kind) => {
    const original = await image().toFormat(kind).toBuffer();
    const file = new File([new Uint8Array(original)], "avatar." + kind, { type: "image/" + kind });
    const photo = await prepareProfilePhoto(file);
    expect(await sharp(photo).metadata()).toMatchObject({ format: "webp", width: 192, height: 192 });
  });

  it("rejects disguised formats, corrupted images, and oversized input", async () => {
    const png = await image().png().toBuffer();
    await expect(
      prepareProfilePhoto(new File([new Uint8Array(png)], "photo.jpg", { type: "image/jpeg" })),
    ).rejects.toThrow();
    await expect(prepareProfilePhoto(new File(["oops"], "photo.png", { type: "image/png" }))).rejects.toThrow();
    await expect(
      prepareProfilePhoto(new File([new Uint8Array(PROFILE_PHOTO_BYTES + 1)], "photo.png", { type: "image/png" })),
    ).rejects.toThrow();
    await expect(prepareProfilePhoto(new File(["<svg/>"], "photo.svg", { type: "image/svg+xml" }))).rejects.toThrow();
  });
});
